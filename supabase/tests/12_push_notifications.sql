-- LOCAL TEST ONLY (run after 00_stub and migrations 0002..0021). Fakes pg_net and Vault.
create schema if not exists net;
create schema if not exists vault;
create table if not exists net.sent(id bigserial primary key, url text, body jsonb, headers jsonb);
create or replace function net.http_post(url text, body jsonb default '{}', headers jsonb default '{}') returns bigint
language sql as $$ insert into net.sent(url, body, headers) values (url, body, headers) returning id $$;
create table if not exists vault.decrypted_secrets(name text, decrypted_secret text);
insert into vault.decrypted_secrets values ('push_secret','s'), ('push_worker_url','https://w.test/');

insert into auth.users(id) values ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000a2');
insert into companies(company_name) values ('t');
insert into profiles(user_id, company_id, full_name, role) values
  ('00000000-0000-0000-0000-0000000000a1', 1, 'Own Er', 'owner'), ('00000000-0000-0000-0000-0000000000a2', 1, 'Aina B', 'staff');
insert into products(company_id, product_name, unit_of_measure, min_stock_threshold) values (1, 'Orange', 'kg', 2);
insert into batches(company_id, product_id, initial_quantity, current_quantity, received_date, status) values (1, 1, 3, 3, current_date, 'active');

set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select push_subscribe('https://web.push.apple.com/own', repeat('p', 80), repeat('a', 20), 'en');
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a2';
select push_subscribe('https://fcm.googleapis.com/aina', repeat('p', 80), repeat('a', 20), 'ms');
do $$ begin
  perform push_subscribe('https://evil.example.com/x', repeat('p', 80), repeat('a', 20));
  raise exception 'bad endpoint accepted';
exception when check_violation then null; end $$;

-- Live Watch takes 1.5 kg in two ledger rows: one "taken" (owner only) and one "low" (owner and staff)
begin;
insert into stock_transactions(company_id, batch_id, transaction_type, quantity_change, notes, is_automated)
  values (1, 1, 'usage', -1, 'Live Watch', true), (1, 1, 'usage', -0.5, 'Live Watch', true);
update batches set current_quantity = 1.5;
commit;
do $$ declare t jsonb; begin
  assert (select count(*) from net.sent) = 2, 'expected 2 sends, got ' || (select count(*) from net.sent);
  select body->'messages' into t from net.sent order by id limit 1;
  assert jsonb_array_length(t) = 1 and t->0->>'title' = '1.5 kg Orange taken', t::text;
  select body->'messages' into t from net.sent order by id desc limit 1;
  assert jsonb_array_length(t) = 2 and t::text like '%Orange hampir habis%', t::text;
  assert (select url from net.sent limit 1) = 'https://w.test/api/push';
end $$;

-- already low: using more does not repeat "low"; running out says so once
truncate net.sent;
begin;
insert into stock_transactions(company_id, batch_id, transaction_type, quantity_change) values (1, 1, 'usage', -0.5);
update batches set current_quantity = 1;
commit;
do $$ begin assert (select count(*) from net.sent) = 0; end $$;
begin;
insert into stock_transactions(company_id, batch_id, transaction_type, quantity_change) values (1, 1, 'usage', -1);
update batches set current_quantity = 0, status = 'depleted';
commit;
do $$ begin assert (select body::text from net.sent) like '%out of stock%'; end $$;

-- staff asks: only the owner hears. Switched off by the owner: nobody does.
truncate net.sent;
insert into stock_in_requests(company_id, submitted_by, product_id, quantity, status) values (1, '00000000-0000-0000-0000-0000000000a2', 1, 10, 'pending');
do $$ declare t jsonb; begin
  select body->'messages' into t from net.sent;
  assert jsonb_array_length(t) = 1 and t->0->>'body' = 'Aina: stock in 10 kg Orange', t::text;
end $$;
do $$ begin
  perform set_push_rule('push_approval', false);
  raise exception 'staff changed a rule';
exception when others then assert sqlerrm like '%only the owner%', sqlerrm; end $$;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select set_push_rule('push_approval', false);
truncate net.sent;
insert into approvals(company_id, kind, requested_by) values (1, 'waste', '00000000-0000-0000-0000-0000000000a2');
do $$ begin assert (select count(*) from net.sent) = 0; end $$;

-- nobody but the database may send
do $$ begin
  assert not has_function_privilege('authenticated', '_push_send(bigint,text[],uuid,uuid,text,text,text,text,text)', 'execute');
  assert not has_function_privilege('anon', 'push_subscribe(text,text,text,text)', 'execute');
end $$;
select 'PUSH OK';
