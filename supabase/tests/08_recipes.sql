-- LOCAL TEST ONLY. After 0002..0010 and the demo company (owner/admin/staff @smartstock.test).
\set ON_ERROR_STOP off
create or replace function as_email(e text) returns void language plpgsql security definer as $$ begin
  perform set_config('request.jwt.claim.sub', (select id::text from auth.users where email=e limit 1), false); end $$;
grant execute on function as_email(text) to authenticated;
insert into auth.users(email) select 'owner@other.test' where not exists (select 1 from auth.users where email='owner@other.test');
set role authenticated;
select as_email('owner@smartstock.test');
select reset_demo();

\echo == 1. admin saves a recipe (quantity in the product unit: 0.5 kg banana)
select as_email('admin@smartstock.test');
select save_recipe(null, 'Banana cake', 1,
  jsonb_build_array(jsonb_build_object('product_id', (select product_id from products where sku='FR-BNN'), 'quantity', 0.5),
                    jsonb_build_object('product_id', (select product_id from products where sku='FR-STR'), 'quantity', 0.2))) as cake \gset
select recipe_name, servings, (select count(*) from recipe_ingredients where recipe_id = :cake) as ingredients from recipes where recipe_id = :cake;

\echo == 2. refused: staff saving, duplicate name, empty list, zero quantity, direct insert (expect 5 errors)
select as_email('staff@smartstock.test');
select save_recipe(null, 'Staff cake', 1, '[{"product_id":1,"quantity":1}]');
select as_email('admin@smartstock.test');
select save_recipe(null, ' banana CAKE ', 1, '[{"product_id":1,"quantity":1}]');
select save_recipe(null, 'Empty', 1, '[]');
select save_recipe(null, 'Zero', 1, '[{"product_id":1,"quantity":0}]');
insert into recipes(company_id, recipe_name) values (auth_company_id(), 'sneaky');

\echo == 3. editing replaces the ingredient list
select save_recipe(:cake, 'Banana cake', 2, jsonb_build_array(jsonb_build_object('product_id', (select product_id from products where sku='FR-BNN'), 'quantity', 0.6)));
select servings, (select string_agg(quantity::text, ',') from recipe_ingredients where recipe_id = :cake) as qty from recipes where recipe_id = :cake;

\echo == 4. use_recipe is all or nothing: banana is out of stock in the demo, nothing is taken (expect 1 error naming banana)
select as_email('staff@smartstock.test');
select sum(current_quantity) as total_before from batches \gset
select use_recipe(:cake, 1);
select sum(current_quantity) = :total_before as unchanged from batches;

\echo == 5. a recipe with stock: staff cooks it twice, FEFO usage rows carry the recipe note
select as_email('owner@smartstock.test');
select save_recipe(null, 'Fruit salad', 4,
  jsonb_build_array(jsonb_build_object('product_id', (select product_id from products where sku='FR-APL'), 'quantity', 0.3),
                    jsonb_build_object('product_id', (select product_id from products where sku='FR-PNP'), 'quantity', 0.25))) as salad \gset
select as_email('staff@smartstock.test');
select (select sum(current_quantity) from batches b join products p using (product_id) where p.sku='FR-APL') as apple_before \gset
select jsonb_array_length(use_recipe(:salad, 2)) as items_taken;
select :apple_before - (select sum(current_quantity) from batches b join products p using (product_id) where p.sku='FR-APL') as apple_taken_expect_0_6;
select notes, sum(quantity_change) from stock_transactions where notes like 'Recipe:%' group by 1;
select use_recipe(:salad, 0);  -- expect error

\echo == 6. company isolation: another company sees none of these recipes and cannot use or edit them (expect 0, 0 and 3 errors)
select as_email('owner@other.test');
select create_company('Other Bakery', null, 'Other');
select count(*) from recipes;
select count(*) from recipe_ingredients;
select use_recipe(:salad, 1);
select save_recipe(:salad, 'Mine now', 1, '[{"product_id":1,"quantity":1}]');
select save_recipe(null, 'Uses their product', 1, '[{"product_id":1,"quantity":1}]');

\echo == 7. delete is soft, manager only; the name can be reused afterwards (expect 1 error)
select as_email('staff@smartstock.test');
select delete_recipe(:cake);
select as_email('admin@smartstock.test');
select delete_recipe(:cake);
select count(*) as live_recipes from recipes where deleted_at is null;
select save_recipe(null, 'Banana cake', 1, jsonb_build_array(jsonb_build_object('product_id', (select product_id from products where sku='FR-BNN'), 'quantity', 0.5))) is not null as reused;

\echo == 8. recipe changes are logged in audit_logs
select count(*) > 0 as audited from audit_logs where table_name = 'recipes';
reset role;
