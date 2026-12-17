-- =====================================================================
-- SmartStock Intelligence — 0014 AI scan: saved scans, unit weight, auto-waste rules, undo.
-- Safe to re-run. Run AFTER 0013. Nothing here changes existing data.
--   products.unit_grams      what ONE piece weighs in this shop (owner calibrates by weighing 5 pieces)
--   inspections.*            weight / piece count / which AI answered, saved with every scan
--   company_settings         auto_waste (on/off), auto_waste_min_conf (0.5-1), auto_waste_max_kg (0-50)
--   ai_scan_waste(i, qty)    deducts a rotten scan from stock (oldest batch first), only inside the rules below
--   undo_ai_waste(i)         puts that deduction back; managers any time, staff within 1 hour
-- Rules enforced on the server (the phone can not skip them): the scan says spoiled (the table's word for rotten), confidence >= min,
-- quantity <= max kg and the item is counted in kg, staff stay under their waste limit, one scan = one deduction.
-- =====================================================================

alter table products add column if not exists unit_grams numeric;
alter table products drop constraint if exists products_unit_grams_check;
alter table products add constraint products_unit_grams_check check (unit_grams is null or (unit_grams > 0 and unit_grams <= 5000));

alter table inspections add column if not exists weight_g numeric;
alter table inspections add column if not exists piece_count int;
alter table inspections add column if not exists source text;
alter table inspections drop constraint if exists inspections_source_check;
alter table inspections add constraint inspections_source_check check (source is null or source in ('model','claude','manual'));
alter table inspections drop constraint if exists inspections_weight_check;
alter table inspections add constraint inspections_weight_check check ((weight_g is null or weight_g >= 0) and (piece_count is null or piece_count >= 0));

alter table company_settings
  add column if not exists auto_waste boolean not null default true,
  add column if not exists auto_waste_min_conf numeric not null default 0.90,
  add column if not exists auto_waste_max_kg numeric not null default 1;
alter table company_settings drop constraint if exists company_settings_auto_waste_check;
alter table company_settings add constraint company_settings_auto_waste_check
  check (auto_waste_min_conf between 0.5 and 1 and auto_waste_max_kg > 0 and auto_waste_max_kg <= 50);

-- ---------------------------------------------------------------------
-- update_settings: same function as 0009 plus the three auto-waste keys (owner only)
-- ---------------------------------------------------------------------
create or replace function update_settings(p_patch jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare c bigint := _need_member(); k text; s company_settings;
  known text[] := array['autonomy','auto_order_limit','auto_order_daily_cap','waste_approval_limit','expiring_soon_days',
                        'admin_can_see_finance','low_alert','expiry_alert','flag_anomaly','confirm_voice',
                        'auto_waste','auto_waste_min_conf','auto_waste_max_kg'];
begin
  if auth_role() <> 'owner' then raise exception 'only the owner can change rules'; end if;
  if jsonb_typeof(p_patch) <> 'object' then raise exception 'settings must be an object'; end if;
  for k in select jsonb_object_keys(p_patch) loop
    if not (k = any(known)) then raise exception 'unknown setting: %', k; end if;
  end loop;
  insert into company_settings(company_id) values (c) on conflict do nothing;
  begin
    update company_settings set
      autonomy = case when p_patch ? 'autonomy' then p_patch->>'autonomy' else autonomy end,
      auto_order_limit = case when p_patch ? 'auto_order_limit' then (p_patch->>'auto_order_limit')::numeric else auto_order_limit end,
      auto_order_daily_cap = case when p_patch ? 'auto_order_daily_cap' then (p_patch->>'auto_order_daily_cap')::numeric else auto_order_daily_cap end,
      waste_approval_limit = case when p_patch ? 'waste_approval_limit' then (p_patch->>'waste_approval_limit')::numeric else waste_approval_limit end,
      expiring_soon_days = case when p_patch ? 'expiring_soon_days' then (p_patch->>'expiring_soon_days')::int else expiring_soon_days end,
      admin_can_see_finance = case when p_patch ? 'admin_can_see_finance' then (p_patch->>'admin_can_see_finance')::boolean else admin_can_see_finance end,
      low_alert = case when p_patch ? 'low_alert' then (p_patch->>'low_alert')::boolean else low_alert end,
      expiry_alert = case when p_patch ? 'expiry_alert' then (p_patch->>'expiry_alert')::boolean else expiry_alert end,
      flag_anomaly = case when p_patch ? 'flag_anomaly' then (p_patch->>'flag_anomaly')::boolean else flag_anomaly end,
      confirm_voice = case when p_patch ? 'confirm_voice' then (p_patch->>'confirm_voice')::boolean else confirm_voice end,
      auto_waste = case when p_patch ? 'auto_waste' then (p_patch->>'auto_waste')::boolean else auto_waste end,
      auto_waste_min_conf = case when p_patch ? 'auto_waste_min_conf' then (p_patch->>'auto_waste_min_conf')::numeric else auto_waste_min_conf end,
      auto_waste_max_kg = case when p_patch ? 'auto_waste_max_kg' then (p_patch->>'auto_waste_max_kg')::numeric else auto_waste_max_kg end,
      updated_at = now()
     where company_id = c returning * into s;
  exception when check_violation or invalid_text_representation or numeric_value_out_of_range then
    raise exception 'that value is not allowed';
  end;

  if p_patch ? 'autonomy' and s.autonomy = 'suggest' then
    update approvals set status = 'rejected', decided_at = now(), reason = 'auto: autonomy set to suggest only'
     where company_id = c and kind = 'purchase_order' and status = 'pending' and (payload->>'auto')::boolean is true;
  end if;
  if s.autonomy = 'auto' then perform _auto_place(c); end if;
end $$;

-- ---------------------------------------------------------------------
-- Auto-waste from a scan. Returns the quantity deducted. Raises (so the app falls back to an
-- Approvals proposal) whenever a rule is not met.
-- ---------------------------------------------------------------------
create or replace function ai_scan_waste(p_inspection bigint, p_qty numeric) returns numeric
language plpgsql security definer set search_path = public as $$
declare c bigint := _need_member(); i inspections; p products; s company_settings;
  avail numeric; cost numeric; left_q numeric := p_qty; b record; take numeric; wid bigint;
begin
  select * into i from inspections where inspection_id = p_inspection and company_id = c;
  if not found then raise exception 'scan not found'; end if;
  if i.product_id is null then raise exception 'scan has no item'; end if;
  select * into p from products where product_id = i.product_id and company_id = c and deleted_at is null;
  if not found then raise exception 'item not found'; end if;
  select * into s from company_settings where company_id = c;
  if not found then s.auto_waste := true; s.auto_waste_min_conf := 0.90; s.auto_waste_max_kg := 1; s.waste_approval_limit := 50; end if;

  if not s.auto_waste then raise exception 'auto waste is switched off'; end if;
  if i.freshness_label is distinct from 'spoiled' then raise exception 'only a spoiled scan can be written off automatically'; end if;
  if coalesce(i.confidence_score, 0) < s.auto_waste_min_conf then raise exception 'AI is not sure enough (% needed)', s.auto_waste_min_conf; end if;
  if p_qty is null or p_qty <= 0 then raise exception 'quantity must be > 0'; end if;
  if p.unit_of_measure is distinct from 'kg' then raise exception 'automatic waste works for items counted in kg'; end if;
  if p_qty > s.auto_waste_max_kg then raise exception 'above the automatic limit of % kg; ask for approval', s.auto_waste_max_kg; end if;
  if exists (select 1 from waste_records where inspection_id = p_inspection) then raise exception 'this scan was already written off'; end if;

  select coalesce(sum(current_quantity),0),
         coalesce(sum(current_quantity * coalesce(unit_cost,0)) / nullif(sum(current_quantity),0), 0) * p_qty
    into avail, cost from batches
   where company_id = c and product_id = p.product_id and status in ('active','expired') and deleted_at is null and current_quantity > 0;
  if avail < p_qty then raise exception 'not enough stock: % available, % requested', avail, p_qty; end if;
  if not is_manager() and cost > coalesce(s.waste_approval_limit, 50) then
    raise exception 'waste value % is above your limit; ask an owner/admin', round(cost,2);
  end if;

  for b in select batch_id, current_quantity from batches
            where company_id = c and product_id = p.product_id and status in ('active','expired') and deleted_at is null and current_quantity > 0
            order by expiry_date nulls last, received_date, batch_id for update
  loop
    exit when left_q <= 0;
    take := least(b.current_quantity, left_q);
    wid := _waste_batch(c, auth.uid(), b.batch_id, take, 'spoiled', p_inspection);
    update waste_records set is_automated = true where waste_id = wid;
    update stock_transactions set is_automated = true where transaction_id = (select transaction_id from waste_records where waste_id = wid);
    left_q := left_q - take;
  end loop;
  return p_qty;
end $$;

-- ---------------------------------------------------------------------
-- Undo: puts the quantity back in the same batches and removes the waste lines (audit_logs keeps
-- the old values; an UNDO_AI_WASTE line is added). Returns how many waste lines were reversed.
-- shortcut: staff window is a fixed 1 hour, make it a setting if owners ask.
-- ---------------------------------------------------------------------
create or replace function undo_ai_waste(p_inspection bigint) returns int
language plpgsql security definer set search_path = public as $$
declare c bigint := _need_member(); w record; n int := 0;
begin
  for w in select * from waste_records
            where inspection_id = p_inspection and company_id = c and is_automated
            order by waste_id for update
  loop
    if not is_manager() and w.recorded_at < now() - interval '1 hour' then
      raise exception 'too late to undo; ask an owner/admin';
    end if;
    update batches set current_quantity = current_quantity + w.wasted_quantity,
           status = case when status = 'depleted' then
                      case when expiry_date is not null and expiry_date < current_date then 'expired' else 'active' end
                    else status end
     where batch_id = w.batch_id and company_id = c;
    delete from waste_records where waste_id = w.waste_id;
    delete from stock_transactions where transaction_id = w.transaction_id;
    insert into audit_logs(company_id, user_id, action, table_name, record_id, old_value)
      values (c, auth.uid(), 'UNDO_AI_WASTE', 'waste_records', w.waste_id, to_jsonb(w));
    n := n + 1;
  end loop;
  return n;
end $$;

revoke all on function ai_scan_waste(bigint, numeric), undo_ai_waste(bigint) from public, anon;
grant execute on function ai_scan_waste(bigint, numeric), undo_ai_waste(bigint) to authenticated;
revoke all on function update_settings(jsonb) from public, anon;
grant execute on function update_settings(jsonb) to authenticated;
