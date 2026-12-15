-- needs the users and companies made by 01_scenarios.sql: 1111 owner of company A, 2222 staff of A, 3333 owner of company B
\echo == 1. column and view
reset role;
select column_name from information_schema.columns where table_name = 'product_overview' order by ordinal_position desc limit 1;
select count(*) = 0 as existing_rows_untouched from products where image_url is not null;

\echo == 2. owner sets a picture path, too long is refused
set role authenticated; select as_user('11111111-1111-1111-1111-111111111111');
select auth_company_id() as company_a \gset
select product_id as pid from products order by product_id limit 1 \gset
update products set image_url = :'company_a' || '/p1.png' where product_id = :pid;
select image_url = :'company_a' || '/p1.png' as owner_saved from product_overview where product_id = :pid;
do $$ begin update products set image_url = repeat('x', 301); raise notice 'NOT BLOCKED'; exception when check_violation then raise notice 'blocked'; end $$;

\echo == 3. bucket
reset role;
select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'item-images';

\echo == 4. who may add pictures
set role authenticated; select as_user('11111111-1111-1111-1111-111111111111');
insert into storage.objects(bucket_id, name) values ('item-images', :'company_a' || '/own.png');
select count(*) = 1 as owner_added_own_folder from storage.objects where name = :'company_a' || '/own.png';
do $$ begin insert into storage.objects(bucket_id, name) values ('item-images', '999999/other.png'); raise notice 'NOT BLOCKED'; exception when insufficient_privilege then raise notice 'blocked (other company folder)'; end $$;
do $$ begin insert into storage.objects(bucket_id, name) values ('other-bucket', 'x.png'); raise notice 'inserted outside bucket (stub has no policy for it)'; exception when others then raise notice 'blocked (other bucket)'; end $$;
select as_user('22222222-2222-2222-2222-222222222222');
do $$ begin insert into storage.objects(bucket_id, name) values ('item-images', (select auth_company_id()::text) || '/staff.png'); raise notice 'NOT BLOCKED'; exception when insufficient_privilege then raise notice 'blocked (staff)'; end $$;
select as_user('33333333-3333-3333-3333-333333333333');
do $$ begin insert into storage.objects(bucket_id, name) values ('item-images', (select auth_company_id()::text) || '/b.png'); raise notice 'owner of company B added to own folder'; exception when others then raise notice 'NOT ALLOWED'; end $$;

\echo == 5. who may delete
select as_user('22222222-2222-2222-2222-222222222222');
with d as (delete from storage.objects where name = :'company_a' || '/own.png' returning 1) select count(*) as staff_deleted from d;
select as_user('33333333-3333-3333-3333-333333333333');
with d as (delete from storage.objects where name = :'company_a' || '/own.png' returning 1) select count(*) as other_company_deleted from d;
select as_user('11111111-1111-1111-1111-111111111111');
with d as (delete from storage.objects where name = :'company_a' || '/own.png' returning 1) select count(*) as owner_deleted from d;
