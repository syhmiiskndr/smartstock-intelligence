-- LOCAL TEST ONLY. After 0002..0010 and the demo company (0003).
-- Checks: forecast_history shape, save_demand_predictions (own company only, 30 days, clamped), generate_forecasts
-- switching to the ML prediction (method 'ml') and back to stat-v1 when predictions are missing/stale/short, permissions.
\set ON_ERROR_STOP off
create or replace function as_email(e text) returns void language plpgsql security definer as $$ begin
  perform set_config('request.jwt.claim.sub', (select id::text from auth.users where email=e limit 1), false); end $$;
grant execute on function as_email(text) to authenticated;

insert into auth.users(email) select 'ml@smartstock.test' where not exists (select 1 from auth.users where email='ml@smartstock.test');
insert into auth.users(email) select 'mlother@smartstock.test' where not exists (select 1 from auth.users where email='mlother@smartstock.test');
select as_email('ml@smartstock.test');
set role authenticated;
select create_company('ML Co', null, 'ML');
reset role;
select auth_company_id() as mc \gset
insert into vendors(company_id, vendor_name, lead_time_days) values (:mc, 'V1', 2);
insert into products(company_id, sku, product_name, unit_of_measure, min_stock_threshold, shelf_life_days, capacity) values
  (:mc,'A','Pisang','kg',5,7,500), (:mc,'B','Short','kg',3,7,500);
set role authenticated;
select receive_stock(product_id, (select vendor_id from vendors where company_id=:mc), 100, 1.5, null, null) from products where company_id=:mc;
-- usage: A 20 days x 4 kg, B 3 days x 2 kg (moved into the past below)
select record_usage(product_id, 4) from products p, generate_series(1,20) where company_id=:mc and sku='A';
select record_usage(product_id, 2) from products p, generate_series(1,3) where company_id=:mc and sku='B';
reset role;
with r as (select t.transaction_id, row_number() over (partition by b.product_id order by t.transaction_id) n
             from stock_transactions t join batches b using (batch_id) where t.company_id=:mc and t.transaction_type='usage')
update stock_transactions t set created_at = now() - (r.n || ' days')::interval from r where r.transaction_id = t.transaction_id;
select product_id as pa from products where company_id=:mc and sku='A' \gset
select product_id as pb from products where company_id=:mc and sku='B' \gset
set role authenticated;

\echo == 1. forecast_history: A has 20 days of 4, B has 3 days of 2, last value = yesterday (expect A 20 4 4, B 3 2 2)
select x->>'name' name, jsonb_array_length(x->'history') days, x->'history'->>0 first, x->'history'->>-1 last
  from jsonb_array_elements(forecast_history()->'products') x order by 1;

\echo == 2. without predictions: stat-v1 (expect A weekday stat-v1, B average stat-v1)
select generate_forecasts(true) is not null as ok;
select p.sku, f.method, f.model_version, round(f.avg_daily_demand,2) avg, f.days_to_stockout dts
  from forecasts f join products p using (product_id) where f.company_id=:mc order by 1;

\echo == 3. save 30 days of 10 kg for A and B (expect 2 saved; A switches to ml / catboost-v1, avg 10, dts 2 (20 kg left), reorder needed; B stays stat-v1: only 3 days of history)
select save_demand_predictions(jsonb_build_object('model_version','catboost-v1','predictions', jsonb_build_array(
  jsonb_build_object('product_id', :pa, 'days', (select jsonb_agg(10) from generate_series(1,30))),
  jsonb_build_object('product_id', :pb, 'days', (select jsonb_agg(10) from generate_series(1,30)))))) as saved;
select generate_forecasts(true) is not null as ok;
select p.sku, f.method, f.model_version, round(f.avg_daily_demand,2) avg, f.days_to_stockout dts, f.reorder_needed need
  from forecasts f join products p using (product_id) where f.company_id=:mc order by 1;

\echo == 4. day-by-day predictions are used (first 4 days 20 kg then 1 kg: 20 kg left runs out after 1 day, avg of days 1-7 = (80+3)/7 = 11.86)
select save_demand_predictions(jsonb_build_object('model_version','catboost-v1','predictions', jsonb_build_array(
  jsonb_build_object('product_id', :pa, 'days', (select jsonb_agg(case when g <= 4 then 20 else 1 end order by g) from generate_series(1,30) g)))));
select generate_forecasts(true) is not null as ok;
select f.method, round(f.avg_daily_demand,2) avg, f.days_to_stockout dts from forecasts f where f.product_id=:pa and forecast_date = (select max(forecast_date) from forecasts where product_id=:pa);

\echo == 5. bad input: 29 days, negative/huge values, a product of another company (expect saved 1, min 0, max 100000, demo product untouched)
select save_demand_predictions(jsonb_build_object('predictions', jsonb_build_array(
  jsonb_build_object('product_id', :pa, 'days', (select jsonb_agg(5) from generate_series(1,29))),
  jsonb_build_object('product_id', :pa, 'days', (select jsonb_agg(case when g = 1 then -5 when g = 2 then 1e9 else 3 end order by g) from generate_series(1,30) g)),
  jsonb_build_object('product_id', 1, 'days', (select jsonb_agg(5) from generate_series(1,30)))))) as saved;
select min(qty), max(qty), count(*), max(model_version) ver from demand_predictions where product_id = :pa;
reset role;
select count(*) as demo_product_predictions from demand_predictions where product_id = 1;
set role authenticated;

\echo == 6. stale predictions (made yesterday) are ignored: back to stat-v1
reset role;
update demand_predictions set origin = origin - 1 where product_id = :pa;
set role authenticated;
select generate_forecasts(true) is not null as ok;
select f.method, f.model_version from forecasts f where f.product_id=:pa order by generated_at desc limit 1;

\echo == 7. direct writes are refused (expect 2 errors), anon cannot call the functions (expect 2 errors)
insert into demand_predictions(company_id, product_id, origin, day, qty, model_version) values (:mc, :pa, current_date, current_date, 1, 'x');
delete from demand_predictions;
reset role; set role anon;
select forecast_history();
select save_demand_predictions('{}');
reset role;

\echo == 8. company isolation (expect other company sees 0 predictions and an empty history)
select as_email('mlother@smartstock.test');
set role authenticated;
select create_company('Other ML', null, 'Other');
select count(*) as other_sees from demand_predictions;
select forecast_history()->'products' as other_history;
reset role;
