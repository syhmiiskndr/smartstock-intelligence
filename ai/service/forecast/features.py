"""
Demand-forecast features, shared by training (ai/training/forecast/train.py) and the service (/forecast).
Keep ONE copy of this logic so the model sees exactly the same numbers in training and in the app.

The model is "direct multi-horizon": from one forecast day (the origin, "today") it predicts the usage on
day h = 1..30, where day 1 is today (same convention as generate_forecasts() in Supabase).
Inputs are only things known at the origin: the product's completed daily usage up to yesterday, the product
itself, and the calendar of the target day (weekday, payday, festivals).

The target is scaled by the product's own recent level (base = average of the last 28 days), so one model
works for a stall selling 2 kg a day and one selling 60 kg a day. prediction = ratio x base.
"""
from datetime import date, timedelta
import math

HORIZON = 30
MIN_HISTORY = 7          # fewer completed days than this: no ML forecast (Supabase keeps its own method)
MAX_HISTORY = 56         # only the last 8 weeks are used

# Festivals that move fruit sales in Malaysia (first day of the holiday). Lunar dates are approximate;
# add next years here when they are announced. CNY = oranges / pineapple / apples, Raya = everything before, quiet after.
FESTIVALS = {
    "cny": ["2024-02-10", "2025-01-29", "2026-02-17", "2027-02-06", "2028-01-26"],
    "raya": ["2024-04-10", "2025-03-31", "2026-03-21", "2027-03-10", "2028-02-27"],
    "haji": ["2024-06-17", "2025-06-07", "2026-05-27", "2027-05-17", "2028-05-05"],
    "deepavali": ["2024-10-31", "2025-10-20", "2026-11-08", "2027-10-28", "2028-10-17"],
    "christmas": [f"{y}-12-25" for y in range(2024, 2029)],
}
_FEST = sorted((date.fromisoformat(d), k) for k, ds in FESTIVALS.items() for d in ds)

FEATURES = [
    # product
    "fruit", "unit", "shelf_life",
    # recent history, all relative to base
    "n_days", "m7", "m14", "last1", "last3", "trend", "cv", "zero_frac", "dow_ratio", "dow_n", "log_base",
    # target day
    "h", "dow", "weekend", "dom", "payday", "month", "fest", "days_to_fest", "days_after_fest",
]
CAT_FEATURES = ["fruit", "unit", "fest"]


def norm_fruit(name):
    return " ".join(str(name or "").lower().split()) or "unknown"


def festival_info(d):
    """(festival in the next 14 days or 'none', days until the next festival capped at 31, days since the last one capped at 8)."""
    nxt, prev = None, None
    for fd, k in _FEST:
        if fd >= d and nxt is None:
            nxt = (fd, k)
        if fd <= d:
            prev = (fd, k)
    to = min(31, (nxt[0] - d).days) if nxt else 31
    after = min(8, (d - prev[0]).days) if prev else 8
    name = nxt[1] if nxt and to <= 14 else "none"
    return name, to, after


def _mean(xs):
    return sum(xs) / len(xs) if xs else 0.0


def history_stats(hist, today):
    """hist = completed daily usage, oldest first, the last value is yesterday. Returns (base, stats) or (0, None)."""
    hist = [max(0.0, float(x or 0)) for x in hist][-MAX_HISTORY:]
    n = len(hist)
    if n < MIN_HISTORY:
        return 0.0, None
    last28 = hist[-28:]
    base = _mean(last28)
    if base <= 0:
        return 0.0, None
    m7 = _mean(hist[-7:])
    prev7 = hist[-14:-7]
    sd = math.sqrt(sum((x - base) ** 2 for x in last28) / max(1, len(last28) - 1))
    # weekday of each history value: hist[-1] is yesterday
    dows = [(today - timedelta(days=len(hist) - i)).weekday() for i in range(len(hist))]
    by_dow = {}
    for x, dw in list(zip(hist, dows))[-28:]:
        by_dow.setdefault(dw, []).append(x)
    return base, dict(
        n_days=min(n, MAX_HISTORY),
        m7=m7 / base,
        m14=_mean(hist[-14:]) / base,
        last1=hist[-1] / base,
        last3=_mean(hist[-3:]) / base,
        trend=(m7 / _mean(prev7)) if prev7 and _mean(prev7) > 0 else 1.0,
        cv=sd / base,
        zero_frac=sum(1 for x in last28 if x <= 0) / len(last28),
        log_base=math.log1p(base),
        _by_dow=by_dow,
    )


def rows_for(product, hist, today, horizon=HORIZON):
    """Feature rows for days 1..horizon (day 1 = today). Returns (base, rows); rows is [] when there is too little history."""
    base, st = history_stats(hist, today)
    if st is None:
        return base, []
    by_dow = st["_by_dow"]
    fruit, unit = norm_fruit(product.get("name")), str(product.get("unit") or "kg")
    shelf = float(product.get("shelf_life_days") or 7)
    rows = []
    for h in range(1, horizon + 1):
        d = today + timedelta(days=h - 1)
        same = by_dow.get(d.weekday(), [])
        fest, to, after = festival_info(d)
        f = dict(
            fruit=fruit, unit=unit, shelf_life=shelf,
            n_days=st["n_days"], m7=st["m7"], m14=st["m14"], last1=st["last1"], last3=st["last3"], trend=st["trend"],
            cv=st["cv"], zero_frac=st["zero_frac"], dow_ratio=(_mean(same) / base) if same else 1.0, dow_n=len(same),
            log_base=st["log_base"],
            h=h, dow=d.weekday(), weekend=int(d.weekday() >= 5), dom=d.day, payday=int(d.day >= 25 or d.day <= 3),
            month=d.month, fest=fest, days_to_fest=to, days_after_fest=after,
        )
        rows.append([f[k] for k in FEATURES])
    return base, rows


def stat_v1(hist, today, horizon=HORIZON):
    """The current Supabase forecast (generate_forecasts, 'stat-v1') in Python, used as the baseline in the report.
    Same learning ladder: average (<7 days), trend (7-13), weekday factors (14+)."""
    hist = [max(0.0, float(x or 0)) for x in hist]
    w = min(28, len(hist))
    if w == 0:
        return [0.0] * horizon
    daily = hist[::-1][:w]                       # daily[0] = yesterday (SQL daily[1])
    mean_all = sum(daily) / w
    mean7 = _mean(daily[:7])
    factors = [1.0] * 7                          # indexed by Python weekday (Mon=0)
    if w < 7:
        level = mean_all
    else:
        level = 0.6 * mean7 + 0.4 * mean_all
        if w >= 14 and mean_all > 0:
            s, c = [0.0] * 7, [0] * 7
            for k in range(w):
                dw = (today - timedelta(days=k + 1)).weekday()
                s[dw] += daily[k]; c[dw] += 1
            for i in range(7):
                if c[i]:
                    factors[i] = min(1.8, max(0.5, (c[i] * (s[i] / c[i] / mean_all) + 2) / (c[i] + 2)))
            a = _mean(factors)
            factors = [x / a for x in factors]
    return [level * factors[(today + timedelta(days=h - 1)).weekday()] for h in range(1, horizon + 1)]
