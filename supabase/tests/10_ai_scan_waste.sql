-- LOCAL TEST ONLY. After 0002..0014 and the demo company.
\set ON_ERROR_STOP off
create or replace function as_email(e text) returns void language plpgsql security definer as $$ begin
  perform set_config('request.jwt.claim.sub', (select id::text from auth.users where email=e limit 1), false); end $$;
grant execute on function as_email(text) to authenticated;

-- fixtures as superuser: a rotten-banana scan for item 1, a low-confidence one, a fresh one, and a second company
insert into inspections(company_id,user_id,product_id,predicted_label,freshness_label,confidence_score,weight_g,piece_count,source) values
 (1,(select id from auth.users where email='owner@smartstock.test'),1,'banana','spoiled',0.95,300,3,'model'),
 (1,(select id from auth.users where email='owner@smartstock.test'),1,'banana','spoiled',0.80,300,3,'model'),
 (1,(select id from auth.users where email='owner@smartstock.test'),1,'banana','fresh',0.99,300,3,'model'),
 (1,(select id from auth.users where email='owner@smartstock.test'),1,'banana','spoiled',0.97,5000,40,'claude');
insert into companies(company_name) values ('Other shop');
insert into products(company_id,product_name,unit_of_measure) values (2,'Foreign item','kg');
insert into inspections(company_id,user_id,product_id,freshness_label,confidence_score) values (2,gen_random_uuid(),(select max(product_id) from products),'spoiled',0.99);
select inspection_id as i_ok from inspections where confidence_score=0.95 \gset
select inspection_id as i_low from inspections where confidence_score=0.80 \gset
select inspection_id as i_fresh from inspections where confidence_score=0.99 and company_id=1 \gset
select inspection_id as i_big from inspections where confidence_score=0.97 \gset
select inspection_id as i_foreign from inspections where company_id=2 \gset
select sum(current_quantity) as before_qty from batches where product_id=1 \gset
\echo before_qty :before_qty

set role authenticated;
select as_email('owner@smartstock.test');

\echo == 1. unit weight: positive and sane only (expect 2 errors)
update products set unit_grams = -5 where product_id = 1;
update products set unit_grams = 99999 where product_id = 1;
update products set unit_grams = 120 where product_id = 1;
select unit_grams from products where product_id = 1;

\echo == 2. rules: owner only, bad values refused (expect 3 errors)
select update_settings('{"auto_waste_min_conf":0.3}');
select update_settings('{"auto_waste_max_kg":0}');
select update_settings('{"auto_waste_max_kg":80}');
select as_email('staff@smartstock.test');
select update_settings('{"auto_waste":false}');
select as_email('owner@smartstock.test');
select update_settings('{"auto_waste_max_kg":1.5,"auto_waste_min_conf":0.9}');
select auto_waste, auto_waste_min_conf, auto_waste_max_kg from company_settings where company_id=1;

\echo == 3. rule refusals (expect 6 errors: low confidence, fresh, over kg, foreign scan, zero qty, unknown scan)
select ai_scan_waste(:i_low, 0.3);
select ai_scan_waste(:i_fresh, 0.3);
select ai_scan_waste(:i_big, 5);
select ai_scan_waste(:i_foreign, 0.3);
select ai_scan_waste(:i_ok, 0);
select ai_scan_waste(999999, 0.3);

\echo == 4. a confident rotten scan deducts 0.3 kg, tagged automated and linked to the scan
select ai_scan_waste(:i_ok, 0.3) as deducted;
select wasted_quantity, is_automated, inspection_id = :i_ok as linked from waste_records where inspection_id = :i_ok;
select round(:before_qty - sum(current_quantity), 3) as stock_dropped from batches where product_id = 1;
select count(*) as automated_ledger_lines from stock_transactions where is_automated and transaction_type = 'waste';

\echo == 5. the same scan can not be written off twice (expect 1 error)
select ai_scan_waste(:i_ok, 0.3);

\echo == 6. switch auto waste off: refused (expect 1 error), then on again
select update_settings('{"auto_waste":false}');
select ai_scan_waste(:i_big, 0.5);
select update_settings('{"auto_waste":true}');

\echo == 7. undo puts the exact quantity back and removes the waste line; second undo does nothing
select undo_ai_waste(:i_ok) as reversed;
select round(:before_qty - sum(current_quantity), 3) as stock_dropped_after_undo from batches where product_id = 1;
select count(*) as waste_lines_left from waste_records where inspection_id = :i_ok;
select undo_ai_waste(:i_ok) as second_undo;
select count(*) as undo_audit_lines from audit_logs where action = 'UNDO_AI_WASTE';

\echo == 8. the scan can be written off again after an undo
select ai_scan_waste(:i_ok, 0.3) as redone;
select undo_ai_waste(:i_ok);

\echo == 9. staff: over their waste limit is refused (expect 1 error); late undo refused, owner can (expect 1 error)
select as_email('owner@smartstock.test');
select update_settings('{"waste_approval_limit":0.01}');
select as_email('staff@smartstock.test');
select ai_scan_waste(:i_ok, 0.3);
select as_email('owner@smartstock.test');
select update_settings('{"waste_approval_limit":500}');
select as_email('staff@smartstock.test');
select ai_scan_waste(:i_ok, 0.3) as staff_ok;
reset role;
update waste_records set recorded_at = now() - interval '2 hours' where inspection_id = :i_ok;
set role authenticated;
select as_email('staff@smartstock.test');
select undo_ai_waste(:i_ok);
select as_email('owner@smartstock.test');
select undo_ai_waste(:i_ok) as owner_undo;

\echo == 10. spanning two batches takes the oldest first and undo restores both
reset role;
insert into batches(company_id,product_id,batch_number,initial_quantity,current_quantity,unit_cost,received_date,expiry_date,status)
 values (1,2,'OLD',0.4,0.4,2,current_date-5,current_date+1,'active');
insert into inspections(company_id,user_id,product_id,freshness_label,confidence_score) values (1,(select id from auth.users where email='owner@smartstock.test'),2,'spoiled',0.96);
select max(inspection_id) as i_two from inspections \gset
select sum(current_quantity) as q2_before from batches where product_id=2 \gset
set role authenticated;
select as_email('owner@smartstock.test');
select ai_scan_waste(:i_two, 0.9);
select b.batch_number, w.wasted_quantity from waste_records w join batches b using(batch_id) where w.inspection_id=:i_two order by w.waste_id;
select undo_ai_waste(:i_two) as reversed_two;
select round(:q2_before - sum(current_quantity), 3) as net_change from batches where product_id=2;
select status from batches where batch_number='OLD';

\echo == 11. the other company data is untouched and not reachable
select count(*) as foreign_waste from waste_records where company_id=2;
