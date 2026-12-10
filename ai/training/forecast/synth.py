"""
Synthetic fruit-stall usage history for training and demoing the demand model, while real Supabase data is still thin.

What it imitates (so the model has real patterns to learn, and so they can be explained in the report):
  * each stall has its own size and weekly rhythm: market stalls busier Fri-Sun, office-area stalls quiet at weekends, some flat
  * payday: a little busier from the 25th to the 3rd
  * fruit seasons: harumanis mango Apr-Jun, watermelon in the hot months, strawberry Dec-Feb
  * festivals: CNY week (oranges x3, pineapple x2, apples x1.5), Raya (busy the week before, quiet just after),
    Deepavali and Christmas (small lift)
  * slow drift up or down over months, random closed days, and day-to-day noise
Units follow the app: kg rounded to 0.5, pcs whole numbers.

Run alone to look at it:  py synth.py   (writes synthetic_usage.csv next to this file)
"""
import csv
import math
import random
import sys
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "service"))
from forecast.features import FESTIVALS  # noqa: E402

# name (as in the app), unit, shelf life days, typical daily use at a medium stall
FRUITS = [
    ("pisang berangan", "kg", 5, 9.0), ("oren sunkist", "kg", 14, 6.0), ("epal fuji", "kg", 21, 5.0),
    ("tembikai", "kg", 7, 12.0), ("betik", "kg", 5, 4.0), ("mangga harumanis", "kg", 6, 3.0),
    ("anggur merah", "kg", 7, 2.0), ("strawberi", "pcs", 4, 6.0), ("nanas", "pcs", 6, 5.0), ("jambu batu", "kg", 6, 3.0),
]
FEST_DAYS = {k: [date.fromisoformat(d) for d in v] for k, v in FESTIVALS.items()}


def season(name, d):
    m = d.month
    if name == "mangga harumanis":
        return 2.2 if m in (4, 5, 6) else 0.6
    if name == "tembikai":
        return 1.3 if m in (3, 4, 5, 6) else 0.9
    if name == "strawberi":
        return 1.5 if m in (12, 1, 2) else 0.8
    return 1.0


def festival(name, d):
    k = 1.0
    for fd in FEST_DAYS["cny"]:
        to = (fd - d).days
        if 0 <= to <= 7:
            k *= {"oren sunkist": 3.0, "nanas": 2.0, "epal fuji": 1.5}.get(name, 1.15)
        elif -2 <= to < 0:
            k *= 0.7
    for fd in FEST_DAYS["raya"]:
        to = (fd - d).days
        if 0 <= to <= 6:
            k *= 1.4
        elif -3 <= to < 0:
            k *= 0.55
    for key in ("deepavali", "christmas", "haji"):
        for fd in FEST_DAYS[key]:
            if 0 <= (fd - d).days <= 3:
                k *= 1.15
    return k


def generate(stalls=30, days=540, end=None, seed=7):
    """Returns {series_id: {"product": {...}, "start": date, "values": [daily usage]}}."""
    rnd = random.Random(seed)
    end = end or date.today() - timedelta(days=1)
    start = end - timedelta(days=days - 1)
    out = {}
    for s in range(stalls):
        size = math.exp(rnd.gauss(0, 0.6))                      # small stall .. big stall
        kind = rnd.choice(["market", "market", "office", "flat"])   # each stall has its own weekly rhythm
        if kind == "market":                                    # residential / pasar: busy Fri-Sun
            wk = [1.0, 0.9, 0.95, 1.0, 1.1 + rnd.random() * 0.2, 1.25 + rnd.random() * 0.35, 1.2 + rnd.random() * 0.4]
        elif kind == "office":                                  # near offices: busy weekdays, quiet weekend
            wk = [1.1, 1.1, 1.05, 1.1, 1.0, 0.6 + rnd.random() * 0.2, 0.5 + rnd.random() * 0.2]
        else:                                                   # about the same every day
            wk = [1.0 + rnd.gauss(0, 0.04) for _ in range(7)]
        pay = 1.05 + rnd.random() * 0.15
        sells = [f for f in FRUITS if rnd.random() < 0.85]
        for name, unit, shelf, typ in sells:
            lvl = typ * size * math.exp(rnd.gauss(0, 0.3))
            drift, vals = 0.0, []
            for i in range(days):
                d = start + timedelta(days=i)
                drift = 0.995 * drift + rnd.gauss(0, 0.02)      # slow, bounded drift
                mu = lvl * math.exp(drift) * wk[d.weekday()] * season(name, d) * festival(name, d)
                if d.day >= 25 or d.day <= 3:
                    mu *= pay
                if rnd.random() < 0.02:                         # closed / no sales recorded
                    vals.append(0.0); continue
                x = mu * rnd.gammavariate(6, 1 / 6)              # noise, about +-40%
                vals.append(float(round(x)) if unit == "pcs" else round(x * 2) / 2)
            out[f"s{s:02d}-{name}"] = {"product": {"name": name, "unit": unit, "shelf_life_days": shelf}, "start": start, "values": vals,
                                       "stall": s}
    return out


if __name__ == "__main__":
    data = generate()
    path = Path(__file__).with_name("synthetic_usage.csv")
    with path.open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["series", "name", "unit", "shelf_life_days", "date", "qty"])
        for sid, s in data.items():
            for i, v in enumerate(s["values"]):
                w.writerow([sid, s["product"]["name"], s["product"]["unit"], s["product"]["shelf_life_days"], s["start"] + timedelta(days=i), v])
    print(f"wrote {path} ({len(data)} product series)")
