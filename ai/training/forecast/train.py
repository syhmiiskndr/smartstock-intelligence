"""
Trains the CatBoost demand-forecast model and writes a report comparing it with the forecast the app uses today.

    cd ai\training\forecast
    py train.py                      # synthetic stalls only (default while real data is thin)
    py train.py --real real_usage.csv  # add your real Supabase usage (see README.md for the export query)
    py train.py --xgb                # also train XGBoost, for the comparison table in the report

Writes:
    ai/service/models/forecast_catboost.cbm   the model the AI service loads for POST /forecast
    ai/service/models/forecast_meta.json      version, features, test scores
    forecast_report.md (next to this file)    CatBoost vs current method (stat-v1), per horizon and around festivals
"""
import argparse
import csv
import json
import random
import sys
import time
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
SERVICE = HERE.parents[1] / "service"
sys.path.insert(0, str(SERVICE))
sys.path.insert(0, str(HERE))

from forecast.features import CAT_FEATURES, FEATURES, HORIZON, MAX_HISTORY, MIN_HISTORY, festival_info, rows_for, stat_v1  # noqa: E402
import synth  # noqa: E402

MODEL_VERSION = "catboost-v1"


def load_real(path):
    """CSV with columns product_id,name,unit,shelf_life_days,date,qty (one row per product per day with usage)."""
    by = defaultdict(dict)
    prod = {}
    with open(path, newline="", encoding="utf-8-sig") as f:
        for r in csv.DictReader(f):
            pid = r["product_id"]
            d = date.fromisoformat(r["date"][:10])
            by[pid][d] = by[pid].get(d, 0.0) + float(r["qty"] or 0)
            prod[pid] = {"name": r["name"], "unit": r.get("unit") or "kg", "shelf_life_days": float(r.get("shelf_life_days") or 7)}
    out = {}
    for pid, days in by.items():
        start, end = min(days), max(days)
        n = (end - start).days + 1
        out[f"real-{pid}"] = {"product": prod[pid], "start": start, "values": [days.get(start + timedelta(days=i), 0.0) for i in range(n)],
                              "stall": "real"}
    return out


def origins(series, step, lo=MIN_HISTORY, hi=None):
    n = len(series["values"])
    hi = n - HORIZON if hi is None else hi
    return range(lo, hi + 1, step)


def build(series_map, step, which=None):
    """which(series_id, origin_index) -> bool filters origins. Returns X rows, y ratios, weights, and per-origin info for scoring."""
    X, y, w, info = [], [], [], []
    for sid, s in series_map.items():
        v = s["values"]
        for o in origins(s, step):
            if which and not which(sid, o):
                continue
            today = s["start"] + timedelta(days=o)
            hist = v[max(0, o - MAX_HISTORY):o]
            base, rows = rows_for(s["product"], hist, today)
            if not rows:
                continue
            actual = v[o:o + HORIZON]
            X.extend(rows); y.extend(a / base for a in actual); w.extend([base] * HORIZON)
            info.append({"sid": sid, "today": today, "base": base, "actual": actual, "hist": hist})
    return X, y, w, info


def scores(info, preds):
    """preds: list (one per origin) of HORIZON predictions. WAPE = total abs error / total actual (lower is better)."""
    err = defaultdict(float); tot = defaultdict(float)
    for it, p in zip(info, preds):
        a = it["actual"]
        for h in range(HORIZON):
            e = abs(p[h] - a[h])
            err["all"] += e; tot["all"] += a[h]
            key = "d1_7" if h < 7 else "d8_14" if h < 14 else "d15_30"
            err[key] += e; tot[key] += a[h]
            if festival_info(it["today"] + timedelta(days=h))[0] != "none" and festival_info(it["today"] + timedelta(days=h))[1] <= 7:
                err["festival"] += e; tot["festival"] += a[h]
        err["week_total"] += abs(sum(p[:7]) - sum(a[:7])); tot["week_total"] += sum(a[:7])
    return {k: round(100 * err[k] / tot[k], 1) for k in tot if tot[k] > 0}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--stalls", type=int, default=30)
    ap.add_argument("--days", type=int, default=540)
    ap.add_argument("--step", type=int, default=7, help="days between forecast origins (smaller = more rows, slower)")
    ap.add_argument("--iterations", type=int, default=1500)
    ap.add_argument("--real", help="CSV of real usage exported from Supabase")
    ap.add_argument("--no-synthetic", action="store_true", help="train on --real only")
    ap.add_argument("--xgb", action="store_true", help="also train XGBoost for comparison (report only)")
    ap.add_argument("--out", default=str(SERVICE / "models"))
    ap.add_argument("--seed", type=int, default=7)
    a = ap.parse_args()

    from catboost import CatBoostRegressor, Pool

    t0 = time.time()
    data = {} if a.no_synthetic else synth.generate(a.stalls, a.days, seed=a.seed)
    if a.real:
        real = load_real(a.real)
        print(f"real series: {len(real)} (" + ", ".join(f"{s['product']['name']} {len(s['values'])}d" for s in real.values()) + ")")
        data.update(real)
    if not data:
        sys.exit("no data: give --real or leave synthetic on")

    rnd = random.Random(a.seed)
    stalls = sorted({s["stall"] for s in data.values() if s["stall"] != "real"})
    rnd.shuffle(stalls)
    test_stalls = set(stalls[: max(1, len(stalls) // 5)])            # 20% of stalls never seen in training
    val_stalls = set(stalls[len(test_stalls): len(test_stalls) + max(1, len(stalls) // 10)])  # early stopping

    def real_cut(sid):                                                 # real data: last 30 days of origins are the test
        return len(data[sid]["values"]) - HORIZON - 30

    def split(sid, o):
        st = data[sid]["stall"]
        if st == "real":
            return "test" if o > real_cut(sid) else "train"
        return "test" if st in test_stalls else "val" if st in val_stalls else "train"

    Xtr, ytr, wtr, _ = build(data, a.step, lambda s, o: split(s, o) == "train")
    Xva, yva, wva, _ = build(data, a.step, lambda s, o: split(s, o) == "val")
    Xte, yte, wte, info = build(data, a.step, lambda s, o: split(s, o) == "test")
    print(f"rows: train {len(Xtr)}, val {len(Xva)}, test {len(Xte)}  ({time.time() - t0:.0f}s)")
    if not Xtr:
        sys.exit("not enough history to train (need at least 37 days per product)")

    model = CatBoostRegressor(iterations=a.iterations, learning_rate=0.06, depth=6, loss_function="RMSE", random_seed=a.seed,
                              od_type="Iter", od_wait=100, verbose=200, allow_writing_files=False, thread_count=-1)
    tr = Pool(Xtr, ytr, weight=wtr, feature_names=FEATURES, cat_features=CAT_FEATURES)
    va = Pool(Xva, yva, weight=wva, feature_names=FEATURES, cat_features=CAT_FEATURES) if Xva else None
    model.fit(tr, eval_set=va, use_best_model=bool(va))

    def per_origin(flat, info):
        return [[max(0.0, float(r)) * it["base"] for r in flat[i * HORIZON:(i + 1) * HORIZON]] for i, it in enumerate(info)]

    res = {}
    if info:
        res["catboost"] = scores(info, per_origin(model.predict(Pool(Xte, feature_names=FEATURES, cat_features=CAT_FEATURES)), info))
        res["stat-v1 (current app)"] = scores(info, [stat_v1(it["hist"], it["today"]) for it in info])
        res["last 7-day average"] = scores(info, [[sum(it["hist"][-7:]) / len(it["hist"][-7:])] * HORIZON for it in info])
        if a.xgb:
            res["xgboost"] = scores(info, per_origin(xgb_compare(Xtr, ytr, wtr, Xva, yva, wva, Xte), info))

    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    model.save_model(str(out / "forecast_catboost.cbm"))
    imp = sorted(zip(FEATURES, model.get_feature_importance()), key=lambda x: -x[1])
    meta = {"model_version": MODEL_VERSION, "features": FEATURES, "cat_features": CAT_FEATURES, "horizon": HORIZON,
            "trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "best_iteration": model.get_best_iteration(),
            "rows_train": len(Xtr), "synthetic_stalls": 0 if a.no_synthetic else a.stalls, "real_series": sum(1 for s in data.values() if s["stall"] == "real"),
            "test_wape_pct": res}
    (out / "forecast_meta.json").write_text(json.dumps(meta, indent=2))
    write_report(HERE / "forecast_report.md", meta, res, imp, len(info))
    print(json.dumps(res, indent=2))
    print(f"saved {out / 'forecast_catboost.cbm'} and forecast_report.md in {time.time() - t0:.0f}s")


def xgb_compare(Xtr, ytr, wtr, Xva, yva, wva, Xte):
    """XGBoost needs numbers, so the text columns (fruit, unit, festival) are one-hot encoded first."""
    import numpy as np
    import xgboost as xgb
    ci = [FEATURES.index(c) for c in CAT_FEATURES]
    vocab = {i: sorted({r[i] for r in Xtr}) for i in ci}

    def enc(X):
        M = []
        for r in X:
            row = [float(r[j]) for j in range(len(FEATURES)) if j not in ci]
            for i in ci:
                row.extend(1.0 if r[i] == v else 0.0 for v in vocab[i])
            M.append(row)
        return np.asarray(M, dtype=np.float32)

    # native API on purpose: xgboost's XGBRegressor needs scikit-learn, which Application Control blocks on some laptops
    params = {"eta": 0.06, "max_depth": 6, "subsample": 0.9, "colsample_bytree": 0.9, "objective": "reg:squarederror", "seed": 7}
    dtr = xgb.DMatrix(enc(Xtr), label=ytr, weight=wtr)
    evals = [(xgb.DMatrix(enc(Xva), label=yva, weight=wva), "val")] if Xva else []
    m = xgb.train(params, dtr, num_boost_round=1500, evals=evals, early_stopping_rounds=100 if Xva else None, verbose_eval=False)
    rng = (0, m.best_iteration + 1) if Xva else (0, 0)
    return m.predict(xgb.DMatrix(enc(Xte)), iteration_range=rng)


def write_report(path, meta, res, imp, n_test):
    L = ["# Demand forecast report", "",
         f"Model `{meta['model_version']}` trained {meta['trained_at']} on {meta['rows_train']:,} rows "
         f"({meta['synthetic_stalls']} synthetic stalls, {meta['real_series']} real product series).", "",
         f"Tested on {n_test:,} forecasts the model never saw (held-out stalls, and the last 30 days of real data).", "",
         "Error = WAPE, total absolute error / total actual usage, in %. **Lower is better.**", "",
         "| Method | Days 1-7 | Days 8-14 | Days 15-30 | All 30 days | Week total | Festival weeks |",
         "|---|---|---|---|---|---|---|"]
    for name, s in res.items():
        L.append(f"| {name} | " + " | ".join(str(s.get(k, "-")) for k in ("d1_7", "d8_14", "d15_30", "all", "week_total", "festival")) + " |")
    L += ["", "*Week total* = error on the 7-day total, which is what reorder quantities use. "
          "*Festival weeks* = days in the week before CNY, Raya, Haji, Deepavali or Christmas.", "",
          "## What the model looks at most", "", "| Feature | Importance |", "|---|---|"]
    L += [f"| {k} | {v:.1f} |" for k, v in imp[:12]]
    L += ["", "While most data is synthetic, these numbers show the method works on realistic patterns; "
          "re-run with `--real` as the stall's own history grows."]
    path.write_text("\n".join(L) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
