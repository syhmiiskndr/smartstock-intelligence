Local-only tests (never run on Supabase): start any Postgres 15+, then
`psql -f 00_stub_and_team_schema.sql`, `psql -f ../migrations/0002_backend_foundation.sql`, `psql -f 01_scenarios.sql`.
The stub fakes `auth.*` and the team's tables; the scenarios check RLS, FEFO usage, approvals, invites and company isolation.

Order used locally: 00 stub, 0002, 0004, 0003 (after inserting owner/admin/staff @smartstock.test into auth.users), 0005, then
`01_scenarios.sql`, `02_week1.sql`, `03_demo.sql` (demo flag, `reset_demo()` permissions, empty new company + "load sample data").
`0006_forecast_engine.sql` runs after 0005; `04_forecast.sql` checks the learning ladder (rules/average/trend/weekday), stock-out days,
spoilage risk, draft purchase orders (no duplicates, approve/reject, no vendor, staff cannot approve) and company isolation.
`0007_daily_metrics.sql` runs after 0006; `05_metrics.sql` checks that the daily numbers behind every chart add up to the raw transactions.
`0008_tasks_and_audit.sql` runs after 0007; `06_tasks_audit.sql` checks task generation (no duplicates, auto-close), who may complete / create / cancel
tasks (writes only through functions), the manager-only activity feed (stock, changes with old/new values, completed tasks, paging) and company isolation.
`0012_item_images.sql` (after 0011) adds `products.image_url` to the view and the item-images bucket policies; `08_item_images.sql` checks the owner-only add/see/delete rules and company isolation (the stub fakes the storage tables).
`0009_autonomy_and_settings.sql` runs after 0008; `07_autonomy_settings.sql` checks that only the owner can change rules (bad keys/values refused), suggest/draft/auto purchasing,
per-order limit and daily cap, auto-orders attributed to SmartStock AI and never duplicated, and the low-stock / expiry alert switches.
`0010_ml_forecast.sql` runs after 0009; `08_ml_forecast.sql` checks forecast_history (days from first use to yesterday), save_demand_predictions
(own company only, 30 days, values clamped), generate_forecasts using today's CatBoost predictions (method `ml`, model_version `catboost-v1`) and
falling back to stat-v1 when predictions are stale, short or the product has under 7 days of use, direct writes refused, anon refused, company isolation.
`0013_demo_pictures.sql` runs after 0012; `09_demo_pictures.sql` checks that the demo skus get their sticker path on insert (so "Reset demo data" keeps them), other skus and existing pictures are untouched.
`0014_ai_scan_waste.sql` runs after 0013; `10_ai_scan_waste.sql` checks the auto-waste rules (spoiled + confident + under the kg limit + kg items, one scan = one deduction, staff limit, switch off), oldest-batch-first deduction, exact undo (managers any time, staff within 1 hour), update_settings still owner-only with the three new keys, and company isolation.
