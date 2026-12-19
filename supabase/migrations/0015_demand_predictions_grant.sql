-- 0015: let signed-in users read demand_predictions.
-- 0010 created the table with a row-level policy but no table grant, so the browser got HTTP 403 ("permission denied")
-- and Analytics could never see the CatBoost predictions. Rows are still limited to the user's company by the policy.
grant select on demand_predictions to authenticated;
