-- 0021: Web Push notifications. Safe to run more than once.
-- The database decides who to tell and calls the Worker (/api/push), which encrypts and sends.
-- Needs two Vault secrets (see the PR): push_secret and push_worker_url. Without them nothing is sent.
do $$ begin create extension if not exists pg_net; exception when others then raise notice 'pg_net not available'; end $$;

alter table company_settings
  add column if not exists push_taken boolean not null default true,
  add column if not exists push_low boolean not null default true,
  add column if not exists push_approval boolean not null default true;

-- one row per phone or browser. Only real push services are accepted, so the Worker cannot be aimed elsewhere.
create table if not exists push_subscriptions (
  endpoint text primary key check (length(endpoint) <= 1000 and endpoint ~
    '^https://([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)/'),
  user_id uuid not null references auth.users(id) on delete cascade,
  company_id bigint not null references companies(company_id) on delete cascade,
  p256dh text not null check (length(p256dh) between 20 and 200),
  auth text not null check (length(auth) between 8 and 100),
  lang text not null default 'en' check (lang in ('en','ms')),
  created_at timestamptz not null default now()
);
alter table push_subscriptions enable row level security;
drop policy if exists push_subscriptions_own on push_subscriptions;
create policy push_subscriptions_own on push_subscriptions for select to authenticated using (user_id = auth.uid());
revoke all on push_subscriptions from anon, authenticated;
grant select on push_subscriptions to authenticated;

create or replace function push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_lang text default 'en') returns void
language plpgsql security definer set search_path = public as $$
declare c bigint := auth_company_id();
begin
  if auth.uid() is null or c is null then raise exception 'not signed in'; end if;
  -- the same phone signed in as someone else moves to that person
  insert into push_subscriptions(endpoint, user_id, company_id, p256dh, auth, lang)
  values (p_endpoint, auth.uid(), c, p_p256dh, p_auth, case when p_lang = 'ms' then 'ms' else 'en' end)
  on conflict (endpoint) do update set user_id = excluded.user_id, company_id = excluded.company_id,
    p256dh = excluded.p256dh, auth = excluded.auth, lang = excluded.lang;
  delete from push_subscriptions where user_id = auth.uid() and endpoint not in
    (select endpoint from push_subscriptions where user_id = auth.uid() order by (endpoint = p_endpoint) desc, created_at desc limit 5);
end $$;

create or replace function push_unsubscribe(p_endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;

create or replace function set_push_rule(p_key text, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare c bigint := auth_company_id();
begin
  if auth_role() is distinct from 'owner' then raise exception 'only the owner can change rules'; end if;
  if p_key not in ('push_taken','push_low','push_approval') then raise exception 'unknown setting: %', p_key; end if;
  insert into company_settings(company_id) values (c) on conflict do nothing;
  execute format('update company_settings set %I = $1 where company_id = $2', p_key) using coalesce(p_on, true), c;
end $$;

-- internal: send one message (in each phone's language) to some people of a company.
-- shortcut: a phone that stopped accepting pushes keeps its row (it just fails); clean up if the list ever grows.
create or replace function _push_send(p_company bigint, p_roles text[], p_skip uuid, p_only uuid,
  p_title_en text, p_body_en text, p_title_ms text, p_body_ms text, p_url text) returns void
language plpgsql security definer set search_path = public as $$
declare msgs jsonb; secret text; base text;
begin
  select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth, 'url', p_url,
           'title', case when s.lang = 'ms' then p_title_ms else p_title_en end,
           'body',  case when s.lang = 'ms' then p_body_ms  else p_body_en  end))
    into msgs
    from (select s.* from push_subscriptions s join profiles p on p.user_id = s.user_id
           where s.company_id = p_company and p.company_id = p_company and coalesce(p.is_active, true)
             and p.role = any(p_roles) and s.user_id is distinct from p_skip
             and (p_only is null or s.user_id = p_only)
           limit 100) s;
  if msgs is null then return; end if;
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'push_secret';
  select decrypted_secret into base from vault.decrypted_secrets where name = 'push_worker_url';
  if secret is null or base is null then return; end if;
  perform net.http_post(url := rtrim(base, '/') || '/api/push', body := jsonb_build_object('messages', msgs),
    headers := jsonb_build_object('content-type', 'application/json', 'x-push-secret', secret));
exception when others then
  raise warning 'push not sent: %', sqlerrm;  -- saving stock must never fail because of a notification
end $$;

create or replace function push_test() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  perform _push_send(auth_company_id(), array['owner','admin','staff'], null, auth.uid(),
    'SmartStock', 'Notifications work on this phone.', 'SmartStock', 'Notifikasi berfungsi di telefon ini.', '/profile');
end $$;

-- stock moved: fruit taken (Live Watch) and low / out of stock. Runs once per product when the save commits.
create or replace function _push_on_stock() returns trigger
language plpgsql security definer set search_path = public as $$
declare pid bigint; p products; st company_settings; done text; delta numeric; taken numeric; have numeric; had numeric;
  grams numeric; what text; left_ text;
begin
  select product_id into pid from batches where batch_id = new.batch_id;
  done := coalesce(current_setting('push.done', true), '');
  if pid is null or position(',' || pid || ',' in done) > 0 then return null; end if;
  perform set_config('push.done', done || ',' || pid || ',', true);
  select * into p from products where product_id = pid;
  select * into st from company_settings where company_id = new.company_id;

  select coalesce(sum(t.quantity_change) filter (where b.expiry_date is null or b.expiry_date >= current_date), 0),
         coalesce(-sum(t.quantity_change) filter (where t.is_automated and t.transaction_type = 'usage' and t.notes = 'Live Watch'), 0)
    into delta, taken
    from stock_transactions t join batches b on b.batch_id = t.batch_id
   where b.product_id = pid and t.company_id = new.company_id and t.created_at = now();
  select coalesce(sum(current_quantity), 0) into have from batches
   where product_id = pid and status = 'active' and deleted_at is null and (expiry_date is null or expiry_date >= current_date);
  had := have - delta;
  left_ := trim_scale(round(have, 2)) || ' ' || p.unit_of_measure;

  if taken > 0 and coalesce(st.push_taken, true) then
    grams := nullif(to_jsonb(p)->>'unit_grams', '')::numeric;
    what := case when p.unit_of_measure = 'kg' and grams > 0 then greatest(1, round(taken * 1000 / grams))::text
                 else trim_scale(round(taken, 2)) || ' ' || p.unit_of_measure end || ' ' || p.product_name;
    perform _push_send(new.company_id, array['owner','admin'], null, null,
      what || ' taken', 'Live Watch, ' || left_ || ' left', what || ' diambil', 'Live Watch, tinggal ' || left_, '/activity');
  end if;

  if delta < 0 and coalesce(st.push_low, true) then
    if have <= 0 and had > 0 then
      perform _push_send(new.company_id, array['owner','admin','staff'], null, null,
        p.product_name || ' is out of stock', 'Time to reorder.', p.product_name || ' habis stok', 'Masa untuk order.', '/stock');
    elsif have < coalesce(p.min_stock_threshold, 0) and had >= p.min_stock_threshold then
      perform _push_send(new.company_id, array['owner','admin','staff'], null, null,
        p.product_name || ' is low', left_ || ' left', p.product_name || ' hampir habis', 'Tinggal ' || left_, '/stock');
    end if;
  end if;
  return null;
exception when others then
  raise warning 'push not sent: %', sqlerrm;
  return null;
end $$;

drop trigger if exists push_stock on stock_transactions;
create constraint trigger push_stock after insert on stock_transactions
  deferrable initially deferred for each row when (new.created_at = now()) execute function _push_on_stock();

-- something is waiting for approval: tell the owner and admins (not the person who asked)
create or replace function _push_on_request() returns trigger
language plpgsql security definer set search_path = public as $$
declare st company_settings; who uuid; name_ text; what text;
begin
  select * into st from company_settings where company_id = new.company_id;
  if not coalesce(st.push_approval, true) then return null; end if;
  if tg_table_name = 'approvals' then
    who := new.requested_by;
    what := case new.kind when 'purchase_order' then 'purchase order' when 'waste' then 'write-off' else 'request' end;
  else
    who := new.submitted_by;
    select 'stock in ' || trim_scale(new.quantity) || ' ' || unit_of_measure || ' ' || product_name
      into what from products where product_id = new.product_id;
  end if;
  select coalesce(nullif(split_part(full_name, ' ', 1), ''), 'SmartStock') into name_ from profiles where user_id = who;
  name_ := coalesce(name_, 'SmartStock');
  perform _push_send(new.company_id, array['owner','admin'], who, null,
    'Approval waiting', name_ || ': ' || coalesce(what, 'request'), 'Menunggu kelulusan', name_ || ': ' || coalesce(what, 'request'), '/approvals');
  return null;
exception when others then
  raise warning 'push not sent: %', sqlerrm;
  return null;
end $$;

drop trigger if exists push_approval on approvals;
create trigger push_approval after insert on approvals
  for each row when (new.status = 'pending' and new.created_at = now()) execute function _push_on_request();
drop trigger if exists push_stock_in on stock_in_requests;
create trigger push_stock_in after insert on stock_in_requests
  for each row when (new.status = 'pending' and new.created_at = now()) execute function _push_on_request();

revoke all on function _push_send(bigint, text[], uuid, uuid, text, text, text, text, text), _push_on_stock(), _push_on_request()
  from public, anon, authenticated;
revoke all on function push_subscribe(text, text, text, text), push_unsubscribe(text), push_test(), set_push_rule(text, boolean) from public, anon;
grant execute on function push_subscribe(text, text, text, text), push_unsubscribe(text), push_test(), set_push_rule(text, boolean) to authenticated;

notify pgrst, 'reload schema';
