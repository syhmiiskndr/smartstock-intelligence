"""
Checks POST /forecast (CatBoost demand model) without a server and without the vision models.
Run from the ai/service folder:   python tests/test_forecast.py
Needs models/forecast_catboost.cbm (made by ai/training/forecast/train.py).
"""
import sys
from datetime import date, timedelta
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(HERE))

from fastapi.testclient import TestClient      # noqa: E402

import app as service                           # noqa: E402
from forecast.features import stat_v1           # noqa: E402

today = date(2026, 12, 10)                      # a Thursday
# 8 weeks of banana: 10 kg on weekdays, 16 kg on Sat/Sun; history ends yesterday
hist = [16.0 if (today - timedelta(days=56 - i)).weekday() >= 5 else 10.0 for i in range(56)]

c = TestClient(service.app)                     # no "with": the vision models are not needed here
body = {"today": today.isoformat(), "products": [
    {"product_id": 1, "name": "Pisang Berangan", "unit": "kg", "shelf_life_days": 5, "history": hist},
    {"product_id": 2, "name": "nanas", "unit": "pcs", "shelf_life_days": 6, "history": [3, 4, 2]},   # too short
    {"product_id": 3, "name": "new fruit", "unit": "kg", "history": [0] * 20},                     # never sold
]}
r = c.post("/forecast", json=body); assert r.status_code == 200, r.text
j = r.json()
print("forecast:", {k: j[k] for k in ("model_version", "today", "skipped", "elapsed_ms")})
assert j["model_version"].startswith("catboost"), j
assert sorted(j["skipped"]) == [2, 3], j["skipped"]
assert len(j["predictions"]) == 1
days = j["predictions"][0]["days"]
assert len(days) == 30 and all(x >= 0 for x in days), days

# the weekly pattern is kept: Sat/Sun forecast above the weekday forecast, both near the history
wk = [x for h, x in enumerate(days[:14]) if (today + timedelta(days=h)).weekday() < 5]
we = [x for h, x in enumerate(days[:14]) if (today + timedelta(days=h)).weekday() >= 5]
print(f"weekday avg {sum(wk)/len(wk):.1f} kg, weekend avg {sum(we)/len(we):.1f} kg (history 10 / 16)")
assert sum(we) / len(we) > sum(wk) / len(wk) * 1.15
assert 6 < sum(wk) / len(wk) < 15 and 10 < sum(we) / len(we) < 24
# same ballpark as the current method over a week
assert 0.6 < sum(days[:7]) / sum(stat_v1(hist, today)[:7]) < 1.5

# bad input is refused, not crashed
assert c.post("/forecast", json={"products": [{"product_id": "x"}]}).status_code == 422
assert c.post("/forecast", json={"products": []}).json()["predictions"] == []

# API key is enforced when set
service.API_KEY = "k"
assert c.post("/forecast", json=body).status_code == 401
assert c.post("/forecast", json=body, headers={"x-api-key": "k"}).status_code == 200
service.API_KEY = ""
print("ALL FORECAST CHECKS PASSED")
