-- =====================================================================
-- SmartStock Intelligence — 0010 machine-learning demand forecast (CatBoost). ADDITIVE, safe to re-run. Run AFTER 0009.
--
-- The forecast engine (0006) keeps everything it does (stock-out days, safety stock, FEFO spoilage, reorder point,
-- draft purchase orders). Only the daily-usage prediction can now come from the CatBoost model in the AI service:
--
--   forecast_history()            -> the company's completed daily usage per product (last 56 days), for POST /forecast
--   save_demand_predictions(p)    <- the service's answer: 30 days per product, stored in demand_predictions
--   generate_forecasts()          uses those predictions when they are from TODAY, cover 30 days and the product has
--                                 7+ days of usage (method 'ml', model_version e.g. 'catboost-v1').
--                                 Otherwise it falls back to its own learning ladder (stat-v1), exactly as before.
-- =====================================================================

-- The team's original forecasts table allowed ONE row per product per month (unique company_id, product_id, forecast_month).
-- The engine writes one row per product per DAY (uq_forecast_day from 0006), so from the 2nd day of a month
-- generate_forecasts() failed with 23505 / HTTP 409. The daily unique index replaces it.
alter table forecasts drop constraint if exists forecasts_company_id_product_id_forecast_month_key;

create table if not exists demand_predictions (
  company_id    bigint not null references companies(company_id) on delete cascade,
  product_id    bigint not null references products(product_id) on delete cascade,
  origin        date not null,                   -- the company's "today" when the prediction was made
  day           date not null,                   -- the day predicted (origin .. origin + 29)
  qty           numeric not null check (qty >= 0),
  model_version text not null,
  created_at    timestamptz not null default now(),
  primary key (company_id, product_id, day)
);
alter table demand_predictions enable row level security;
drop policy if exists demand_predictions_select on demand_predictions;
create policy demand_predictions_select on demand_predictions for select to authenticated using (company_id = auth_company_id());
revoke insert, update, delete on demand_predictions from authenticated, anon;   -- written only by save_demand_predictions

-- ---------------------------------------------------------------------
-- forecast_history: what the model needs, in the shape POST /forecast takes
--   {"today":"2026-12-10","products":[{"product_id":1,"name":"pisang berangan","unit":"kg","shelf_life_days":5,
--                                     "history":[...completed days from the first usage (max 56 days ago) to yesterday]}]}
-- ---------------------------------------------------------------------
create or replace function forecast_history() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c bigint := _need_member(); tz text; today date; res jsonb;
begin
  select coalesce(nullif(timezone,''), 'Asia/Kuala_Lumpur') into tz from companies where company_id = c;
  tz := coalesce(tz, 'Asia/Kuala_Lumpur');
  today := (now() at time zone tz)::date;
  with u as (
    select bb.product_id, (t.created_at at time zone tz)::date dy, sum(-t.quantity_change) q
      from stock_transactions t join batches bb on bb.batch_id = t.batch_id
     where t.company_id = c and t.transaction_type = 'usage' and t.created_at >= now() - interval '58 days'
     group by 1, 2),
  w as (select product_id, min(dy) first from u where dy >= today - 56 and dy < today group by 1)
  select coalesce(jsonb_agg(jsonb_build_object(
           'product_id', p.product_id, 'name', p.product_name, 'unit', p.unit_of_measure, 'shelf_life_days', p.shelf_life_days,
           'history', (select coalesce(jsonb_agg(coalesce(u.q, 0) order by g.dy), '[]'::jsonb)
                         from generate_series(w.first, today - 1, interval '1 day') g(dy)
                         left join u on u.product_id = p.product_id and u.dy = g.dy::date))
         order by p.product_id), '[]'::jsonb)
    into res
    from products p join w on w.product_id = p.product_id
   where p.company_id = c and p.deleted_at is null;
  return jsonb_build_object('today', today, 'products', res);
end $$;

-- ---------------------------------------------------------------------
-- save_demand_predictions: stores the service answer for the caller's company (any member, like generate_forecasts).
--   p = {"model_version":"catboost-v1","predictions":[{"product_id":1,"days":[30 numbers, day 1 = today]}]}
-- Other companies' products are ignored; values are clamped to 0..100000.
-- ---------------------------------------------------------------------
create or replace function save_demand_predictions(p jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare c bigint := _need_member(); tz text; today date; it jsonb; pid bigint; ver text; n int := 0;
begin
  select coalesce(nullif(timezone,''), 'Asia/Kuala_Lumpur') into tz from companies where company_id = c;
  today := (now() at time zone coalesce(tz, 'Asia/Kuala_Lumpur'))::date;
  ver := left(coalesce(nullif(p->>'model_version', ''), 'ml'), 40);
  for it in select * from jsonb_array_elements(coalesce(p->'predictions', '[]'::jsonb)) loop
    pid := (it->>'product_id')::bigint;
    if not exists (select 1 from products where product_id = pid and company_id = c and deleted_at is null) then continue; end if;
    if jsonb_typeof(it->'days') <> 'array' or jsonb_array_length(it->'days') < 30 then continue; end if;
    delete from demand_predictions where company_id = c and product_id = pid;
    insert into demand_predictions(company_id, product_id, origin, day, qty, model_version)
    select c, pid, today, today + (x.i - 1)::int, least(100000, greatest(0, x.v::numeric)), ver
      from jsonb_array_elements_text(it->'days') with ordinality x(v, i)
     where x.i <= 30;
    n := n + 1;
  end loop;
  return n;
end $$;

revoke all on function forecast_history(), save_demand_predictions(jsonb) from public, anon;
grant execute on function forecast_history(), save_demand_predictions(jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- the engine (renamed to _generate_forecasts_core in 0009), unchanged except the "ML forecast" block,
-- the day-by-day projection using ml[k], and model_version
-- ---------------------------------------------------------------------
create or replace function _generate_forecasts_core(p_force boolean default false, p_draft boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c bigint := _need_member();
  tz text; today date;
  pr record; b record;
  n int := 0; drafted int := 0; updated int := 0; cleared int := 0;
  w int; mean_all numeric; sd numeric; mean7 numeric; mean_prev numeric; level numeric; trend numeric;
  factors numeric[]; f_avg numeric; cum numeric[]; pred numeric; run numeric;
  on_hand numeric; incoming numeric; dts numeric; sdate date; prior numeric; consumed numeric; at_risk numeric;
  lead int; vid bigint; safety numeric; rp numeric; cover numeric; target numeric; pos numeric; qty numeric;
  rp_dyn numeric; need boolean; urg text; meth text; conf numeric; cv numeric; ucost numeric; offd int; ix int; k int;
  aid bigint; np jsonb; daily numeric[]; dsum numeric[]; dn int[];
  ml numeric[]; mlv text;
begin
  select coalesce(nullif(timezone,''), 'Asia/Kuala_Lumpur') into tz from companies where company_id = c;
  today := (now() at time zone coalesce(tz, 'Asia/Kuala_Lumpur'))::date;

  if not p_force and exists (select 1 from forecasts where company_id = c and forecast_date = today
                              and generated_at > now() - interval '10 minutes') then
    return jsonb_build_object('skipped', true);
  end if;

  for pr in select product_id, min_stock_threshold, capacity, shelf_life_days, unit_of_measure
              from products where company_id = c and deleted_at is null order by product_id
  loop
    -- ---- stock now and incoming ------------------------------------------------
    select coalesce(sum(current_quantity), 0) into on_hand from batches
     where company_id = c and product_id = pr.product_id and status = 'active' and deleted_at is null
       and (expiry_date is null or expiry_date >= today);
    select coalesce(sum(i.quantity), 0) into incoming
      from purchase_order_items i join purchase_orders o on o.po_id = i.po_id
     where i.company_id = c and i.product_id = pr.product_id and o.status = 'ordered';

    -- ---- usage history: completed days only (today is partial) ------------------
    select least(28, greatest(0, today - min((t.created_at at time zone coalesce(tz,'Asia/Kuala_Lumpur'))::date)))::int
      into w
      from stock_transactions t join batches bb on bb.batch_id = t.batch_id
     where t.company_id = c and bb.product_id = pr.product_id and t.transaction_type = 'usage'
       and t.created_at >= now() - interval '40 days';
    w := coalesce(w, 0);

    mean_all := 0; sd := 0; mean7 := 0; mean_prev := 0; trend := null;
    factors := array[1,1,1,1,1,1,1];
    daily := '{}';
    if w > 0 then
      select array_agg(coalesce(u.q, 0) order by g) into daily
        from generate_series(1, w) g
        left join (select (t.created_at at time zone coalesce(tz,'Asia/Kuala_Lumpur'))::date dy, sum(-t.quantity_change) q
                     from stock_transactions t join batches bb on bb.batch_id = t.batch_id
                    where t.company_id = c and bb.product_id = pr.product_id and t.transaction_type = 'usage'
                      and t.created_at >= now() - interval '40 days'
                    group by 1) u on u.dy = today - g;           -- daily[k] = units used k days ago
      mean_all := (select sum(x) / w from unnest(daily) x);
      if w > 1 then sd := sqrt((select sum((x - mean_all) ^ 2) from unnest(daily) x) / (w - 1)); end if;
      mean7 := (select avg(daily[i]) from generate_series(1, least(7, w)) i);
      if w >= 14 then mean_prev := (select avg(daily[i]) from generate_series(8, 14) i); end if;
    end if;

    if w = 0 then meth := 'rules'; level := 0;
    elsif w < 7 then meth := 'average'; level := mean_all;
    elsif w < 14 then meth := 'trend'; level := 0.6 * mean7 + 0.4 * mean_all;
    else
      meth := 'weekday'; level := 0.6 * mean7 + 0.4 * mean_all;
      if mean_prev > 0 then trend := round((mean7 / mean_prev - 1) * 100, 1); end if;
      if mean_all > 0 then
        dsum := array_fill(0::numeric, array[7]); dn := array_fill(0, array[7]);
        for k in 1..w loop
          ix := extract(dow from today - k)::int + 1;
          dsum[ix] := dsum[ix] + daily[k]; dn[ix] := dn[ix] + 1;
        end loop;
        for k in 1..7 loop
          factors[k] := case when dn[k] > 0
            then least(1.8, greatest(0.5, (dn[k] * (dsum[k] / dn[k] / mean_all) + 2) / (dn[k] + 2))) else 1 end;
        end loop;
        select avg(x) into f_avg from unnest(factors) x;
        for k in 1..7 loop factors[k] := factors[k] / f_avg; end loop;
      end if;
    end if;
    level := coalesce(level, 0);

    -- ---- ML forecast (0010): use today's model predictions when there are 30 of them and 7+ days of history -------
    ml := null; mlv := null;
    if w >= 7 then
      select array_agg(d.qty order by d.day), max(d.model_version) into ml, mlv from demand_predictions d
       where d.company_id = c and d.product_id = pr.product_id and d.origin = today and d.day >= today and d.day < today + 30;
      if coalesce(array_length(ml, 1), 0) = 30 then
        meth := 'ml';
        level := (select avg(x) from unnest(ml[1:7]) x);
      else
        ml := null; mlv := null;
      end if;
    end if;

    -- ---- project 30 days (day 1 = today) -----------------------------------------
    cum := array_fill(0::numeric, array[30]);
    run := 0;
    dts := null; sdate := null;
    for k in 1..30 loop
      pred := case when ml is not null then ml[k] else level * factors[extract(dow from today + k - 1)::int + 1] end;
      if dts is null and pred > 0 and run + pred >= on_hand then
        dts := round(((k - 1) + (on_hand - run) / pred)::numeric, 1);
        sdate := today + floor(dts)::int;
      end if;
      run := run + pred;
      cum[k] := run;
    end loop;
    if on_hand <= 0 and level > 0 then dts := 0; sdate := today; end if;

    -- ---- spoilage: batches that expire before FEFO consumption reaches them -------
    at_risk := 0;
    if w >= 3 and level > 0 then
      prior := 0;
      for b in select current_quantity q, expiry_date e from batches
                where company_id = c and product_id = pr.product_id and status = 'active' and deleted_at is null
                  and current_quantity > 0 and (expiry_date is null or expiry_date >= today)
                order by expiry_date nulls last, received_date, batch_id
      loop
        offd := case when b.e is null then null else b.e - today end;
        if offd is not null and offd <= 30 then
          ix := greatest(offd, 1);
          consumed := least(b.q, greatest(0, cum[ix] - prior));
          at_risk := at_risk + (b.q - consumed);
        end if;
        prior := prior + b.q;
      end loop;
    end if;

    -- ---- reorder point, target level, suggested quantity -----------------------------
    vid := null; lead := null;
    select v.vendor_id, coalesce(v.lead_time_days, 2) into vid, lead from vendors v
     where v.company_id = c and v.vendor_id = (
       select bb.vendor_id from batches bb where bb.company_id = c and bb.product_id = pr.product_id and bb.vendor_id is not null
        order by bb.received_date desc, bb.batch_id desc limit 1);
    if vid is null then
      select v.vendor_id, coalesce(v.lead_time_days, 2) into vid, lead from vendors v where v.company_id = c order by v.vendor_id limit 1;
    end if;
    lead := least(greatest(coalesce(lead, 2), 1), 14);

    select unit_cost into ucost from batches where company_id = c and product_id = pr.product_id and unit_cost is not null
     order by received_date desc, batch_id desc limit 1;

    if level > 0 then
      safety := greatest(level * 0.5, case when w >= 7 then 1.28 * sd * sqrt(lead) else level end);
      rp_dyn := cum[lead] + safety;
      rp := greatest(rp_dyn, coalesce(pr.min_stock_threshold, 0));
      cover := least(7, greatest(2, coalesce(pr.shelf_life_days, 7) / 2.0));
      target := cum[least(30, lead + ceil(cover)::int)] + safety;
    else
      safety := 0; rp_dyn := 0;
      rp := coalesce(pr.min_stock_threshold, 0);
      target := coalesce(pr.min_stock_threshold, 0) * 2;
    end if;
    pos := greatest(0, on_hand - at_risk) + incoming;
    qty := greatest(0, target - pos);
    if pr.capacity is not null and pr.capacity > 0 then qty := least(qty, greatest(0, pr.capacity - pos)); end if;
    qty := case when pr.unit_of_measure = 'pcs' then ceil(qty) else ceil(qty * 2) / 2 end;
    -- reorder when usable stock (minus what will spoil, plus what is on order) will not cover lead time + safety,
    -- or when raw stock is at or below the level the owner set
    need := (pos <= rp_dyn or on_hand + incoming <= coalesce(pr.min_stock_threshold, 0)) and qty > 0 and vid is not null;
    urg := case when dts is not null and dts < lead then 'late' when need then 'soon' else 'ok' end;
    cv := case when mean_all > 0 then sd / mean_all else 0 end;
    conf := round((least(1, w / 14.0) * (1 - least(0.4, cv / 2)))::numeric, 2);

    insert into forecasts(company_id, product_id, forecast_date, forecast_month, predicted_demand, predicted_spoilage_pct,
                          suggested_reorder_level, model_version, estimated_purchase_cost, suggested_order_qty,
                          avg_daily_demand, on_hand, incoming_qty, days_to_stockout, stockout_date, reorder_point, safety_stock,
                          lead_time_days, vendor_id, data_days, confidence, method, trend_pct, at_risk_qty, reorder_needed, urgency, generated_at)
    values (c, pr.product_id, today, date_trunc('month', today)::date, round(cum[30], 2),
            case when on_hand > 0 then round(least(100, at_risk / on_hand * 100), 1) else 0 end,
            round(rp, 2), coalesce(mlv, 'stat-v1'), case when need and ucost is not null then round(qty * ucost, 2) end, case when need then qty end,
            round(level, 3), on_hand, incoming, dts, sdate, round(rp, 2), round(safety, 2),
            lead, vid, w, conf, meth, trend, round(at_risk, 2), need, urg, now())
    on conflict (company_id, product_id, forecast_date) do update set
      predicted_demand = excluded.predicted_demand, predicted_spoilage_pct = excluded.predicted_spoilage_pct,
      suggested_reorder_level = excluded.suggested_reorder_level, model_version = excluded.model_version,
      estimated_purchase_cost = excluded.estimated_purchase_cost, suggested_order_qty = excluded.suggested_order_qty,
      avg_daily_demand = excluded.avg_daily_demand, on_hand = excluded.on_hand, incoming_qty = excluded.incoming_qty,
      days_to_stockout = excluded.days_to_stockout, stockout_date = excluded.stockout_date,
      reorder_point = excluded.reorder_point, safety_stock = excluded.safety_stock, lead_time_days = excluded.lead_time_days,
      vendor_id = excluded.vendor_id, data_days = excluded.data_days, confidence = excluded.confidence, method = excluded.method,
      trend_pct = excluded.trend_pct, at_risk_qty = excluded.at_risk_qty, reorder_needed = excluded.reorder_needed,
      urgency = excluded.urgency, generated_at = excluded.generated_at;
    n := n + 1;

    -- ---- draft purchase orders: suggest only, a person approves ------------------------
    if p_draft then
      select approval_id into aid from approvals
       where company_id = c and kind = 'purchase_order' and status = 'pending'
         and exists (select 1 from jsonb_array_elements(payload->'items') i where (i->>'product_id')::bigint = pr.product_id)
       order by approval_id limit 1;
      np := jsonb_build_object('vendor_id', vid, 'auto', true, 'note', 'SmartStock forecast',
                   'items', jsonb_build_array(jsonb_build_object('product_id', pr.product_id, 'quantity', qty, 'unit_cost', ucost)),
                   'why', jsonb_build_object('days_left', dts, 'lead', lead, 'method', meth, 'data_days', w, 'urgency', urg));
      if need then
        if aid is null then
          if not exists (select 1 from approvals where company_id = c and kind = 'purchase_order' and status = 'rejected'
                            and decided_at > now() - interval '1 day' and coalesce(reason,'') not like 'auto:%'
                            and exists (select 1 from jsonb_array_elements(payload->'items') i where (i->>'product_id')::bigint = pr.product_id)) then
            insert into approvals(company_id, kind, payload, requested_by) values (c, 'purchase_order', np, null);
            drafted := drafted + 1;
          end if;
        else
          update approvals set payload = np where approval_id = aid and (payload->>'auto')::boolean is true
            and payload is distinct from np;
          if found then updated := updated + 1; end if;
        end if;
      elsif aid is not null then
        update approvals set status = 'rejected', decided_at = now(), reason = 'auto: no longer needed'
         where approval_id = aid and (payload->>'auto')::boolean is true;
        if found then cleared := cleared + 1; end if;
      end if;
    end if;
  end loop;

  return jsonb_build_object('forecasts', n, 'drafted', drafted, 'updated', updated, 'cleared', cleared);
end $$;

revoke all on function _generate_forecasts_core(boolean, boolean) from public, anon, authenticated;
