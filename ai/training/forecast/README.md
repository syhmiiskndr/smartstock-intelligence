# Demand forecast (CatBoost)

Predicts how much of each product the stall will use on each of the next 30 days. The app's forecast engine in
Supabase (`generate_forecasts`) then turns that into days-to-stock-out, reorder point, spoilage risk and draft
purchase orders, exactly as before. Without the model it keeps its own statistical method (`stat-v1`).

```
Supabase forecast_history()  ->  AI service POST /forecast (this model)  ->  save_demand_predictions()  ->  generate_forecasts()
```

The app does this by itself once a day per user (in the background) when the AI service address is set.

## Train (Windows, PowerShell)

```powershell
cd ai\training\forecast
py -m pip install catboost xgboost      # once
py train.py --xgb                        # about 1-2 minutes
```

It writes `ai/service/models/forecast_catboost.cbm` + `forecast_meta.json` (the service loads these) and
`forecast_report.md` here: CatBoost vs the current method (stat-v1) vs XGBoost on stalls the model never saw.

## Data

Real usage is still thin, so training uses **synthetic stalls** (`synth.py`): stall size, weekly rhythm (market,
office-area, flat), payday, fruit seasons (harumanis, watermelon, strawberry), CNY / Raya / Deepavali / Christmas
effects, slow drift, closed days and noise. Festival dates are in `ai/service/forecast/features.py` (FESTIVALS);
add next years there.

When the stall has a few weeks of real usage, add it. In the Supabase SQL editor run this, then **Download CSV**
and save it as `ai\training\forecast\real_usage.csv`:

```sql
select p.product_id, p.product_name as name, p.unit_of_measure as unit, p.shelf_life_days,
       (t.created_at at time zone 'Asia/Kuala_Lumpur')::date as date, sum(-t.quantity_change) as qty
  from stock_transactions t join batches b on b.batch_id = t.batch_id join products p on p.product_id = b.product_id
 where t.transaction_type = 'usage' and p.company_id = <your company_id>
 group by 1, 2, 3, 4, 5 order by 1, 5;
```

```powershell
py train.py --real real_usage.csv --xgb
```

Real data is trained on, and its last 30 days are kept aside as a test (shown in the report).

## How the model works

One model for all products ("global"), direct multi-horizon: from today it predicts day 1..30 in one go.
Features (`ai/service/forecast/features.py`, shared with the service so training and the app compute them the same way):
the fruit, unit and shelf life; the last 8 weeks of usage scaled by the product's own 28-day average (7/14-day
averages, yesterday, trend, variability, zero days, same-weekday average); and the target day (weekday, weekend,
payday 25th-3rd, month, upcoming festival and days to it). The target is usage / 28-day average, so one model
fits a small and a big stall. A product needs 7+ days of usage; otherwise the app keeps its own method.
