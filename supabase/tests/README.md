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
`0009_autonomy_and_settings.sql` runs after 0008; `07_autonomy_settings.sql` checks that only the owner can change rules (bad keys/values refused), suggest/draft/auto purchasing,
per-order limit and daily cap, auto-orders attributed to SmartStock AI and never duplicated, and the low-stock / expiry alert switches.
`0010_recipes.sql` runs after 0009; `08_recipes.sql` checks per-company recipes: only owner/admin save or delete (staff and direct inserts are refused),
duplicate names per company, editing replaces the ingredient list, `use_recipe()` is all or nothing (one short ingredient = nothing taken) and writes FEFO usage
with the note "Recipe: <name> x<times>", and another company cannot see, use, edit or point a recipe at products it does not own.
