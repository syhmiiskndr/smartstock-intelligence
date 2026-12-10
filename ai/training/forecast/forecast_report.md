# Demand forecast report

Model `catboost-v1` trained 2026-12-10T15:41:33+00:00 on 386,640 rows (30 synthetic stalls, 0 real product series).

Tested on 3,384 forecasts the model never saw (held-out stalls, and the last 30 days of real data).

Error = WAPE, total absolute error / total actual usage, in %. **Lower is better.**

| Method | Days 1-7 | Days 8-14 | Days 15-30 | All 30 days | Week total | Festival weeks |
|---|---|---|---|---|---|---|
| catboost | 37.6 | 37.9 | 38.2 | 38.0 | 16.7 | 38.7 |
| stat-v1 (current app) | 39.4 | 40.0 | 40.5 | 40.1 | 18.5 | 41.9 |
| last 7-day average | 41.1 | 41.9 | 42.1 | 41.8 | 20.7 | 43.2 |
| xgboost | 37.7 | 38.0 | 38.3 | 38.1 | 16.6 | 38.9 |

*Week total* = error on the 7-day total, which is what reorder quantities use. *Festival weeks* = days in the week before CNY, Raya, Haji, Deepavali or Christmas.

## What the model looks at most

| Feature | Importance |
|---|---|
| month | 22.4 |
| dow_ratio | 8.9 |
| fruit | 8.5 |
| log_base | 7.4 |
| days_to_fest | 7.1 |
| shelf_life | 5.4 |
| dow | 4.4 |
| m14 | 3.7 |
| m7 | 3.5 |
| fest | 3.4 |
| zero_frac | 3.1 |
| dom | 2.8 |

While most data is synthetic, these numbers show the method works on realistic patterns; re-run with `--real` as the stall's own history grows.
