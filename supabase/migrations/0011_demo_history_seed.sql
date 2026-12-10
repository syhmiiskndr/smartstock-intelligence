-- =====================================================================
-- SmartStock Intelligence — 0011 demo data with 65 days of realistic history (ADDITIVE, safe to re-run)
-- Run AFTER 0009. (0010 is taken by the recipes branch.)
--
-- Replaces seed_demo_fruit_shop() so the sample fruit shop looks like a real shop that has been trading for over two months (so 30D and 60D charts have a full "previous period" to compare with):
--   * every day has usage, higher on Fri / Sat / Sun, with a little day-to-day variation (no random(): the same every time)
--   * stock is topped up when it runs low, each delivery is its own batch; usage takes the oldest expiry first (FEFO)
--   * a small amount spoils or expires now and then, so waste is a few ringgit a week, not hundreds
--   * today: Strawberry and Mango are low (and, being fresh, only Pineapple is really about to expire) (the supplier is a day late), Pineapple sold slower this week and is getting old
-- Dates are relative to today, so pressing "Reset demo data" any day gives a fresh, current-looking history.
-- reset_demo() and the "Load sample data" button both call this function, so nothing else changes.
-- =====================================================================

create or replace function seed_demo_fruit_shop() returns int
language plpgsql security definer set search_path = public as $$
declare
  c bigint := _need_manager(); tz text; today date;
  v1 bigint; v2 bigint; v3 bigint; vs bigint[];
  f record; pid bigint; vid bigint; b record; bid bigint;
  d int; dd date; wf numeric[] := array[1.15, 0.8, 0.85, 0.9, 1.0, 1.2, 1.3];   -- Sun..Sat
  onhand numeric; dem numeric; take numeric; qty numeric; cost numeric; ts timestamptz; txid bigint; n int := 0;
  sl int; dem_total numeric;
  sw numeric[] := array[0.2, 0.3, 0.35, 0.15];
  st time[] := array['09:30', '12:30', '15:30', '19:00']::time[];
begin
  if exists (select 1 from products where company_id = c) then raise exception 'this company already has products'; end if;
  select coalesce(nullif(timezone, ''), 'Asia/Kuala_Lumpur') into tz from companies where company_id = c;
  today := (now() at time zone coalesce(tz, 'Asia/Kuala_Lumpur'))::date;
  tz := coalesce(tz, 'Asia/Kuala_Lumpur');

  insert into vendors(company_id, vendor_name, contact_person_name, lead_time_days) values (c,'Segar Jaya','Encik Razak',1) returning vendor_id into v1;
  insert into vendors(company_id, vendor_name, contact_person_name, lead_time_days) values (c,'Ladang Hijau','Puan Salmah',2) returning vendor_id into v2;
  insert into vendors(company_id, vendor_name, contact_person_name, lead_time_days) values (c,'Mill Sentosa','Encik Lim',3) returning vendor_id into v3;
  vs := array[v1, v2, v3];

  -- sku, name, usual vendor, reorder level (kg), shelf days, price, cost, daily use (kg),
  -- restock when stock is at or below this many days of use, each delivery covers this many days, days (counting today) with no delivery at the end: 1 = only today's is missing
  for f in select * from (values
      ('FR-APL','Epal Fuji',        3,  8, 14,  8.90,  5.50, 4.0, 3.0, 9.0, 0),
      ('FR-ORG','Oren Sunkist',     3, 10, 14,  7.50,  4.80, 5.0, 3.0, 9.0, 0),
      ('FR-BNN','Pisang Berangan',  1,  6,  7,  4.50,  2.60, 3.0, 2.5, 3.5, 0),
      ('FR-WML','Tembikai',         2, 12,  10,  3.20,  1.60, 6.0, 2.4, 5.0, 0),
      ('FR-PPY','Betik',            2,  6,  9,  3.80,  2.00, 3.0, 2.0, 4.0, 0),
      ('FR-MNG','Mangga Harumanis', 1,  4,  8, 12.00,  7.50, 2.0, 1.5, 3.0, 1),
      ('FR-GRP','Anggur Merah',     3,  4,  10, 18.00, 11.00, 2.0, 2.0, 4.0, 0),
      ('FR-STR','Strawberi',        1,  3,  6, 15.00,  9.00, 1.5, 1.2, 2.5, 0),
      ('FR-PNP','Nanas',            2,  6,  8,  4.00,  2.20, 3.0, 2.5, 6.0, 0),
      ('FR-GVA','Jambu Batu',       2,  5,  8,  5.00,  2.80, 2.5, 2.0, 3.5, 0)
    ) as t(sku, name, vend, thr, shelf, price, cost, daily, trig, cover, stop)
  loop
    vid := vs[f.vend];
    insert into products(company_id, sku, product_name, unit_of_measure, min_stock_threshold, shelf_life_days, selling_price, capacity)
      values (c, f.sku, f.name, 'kg', f.thr, f.shelf, f.price, ceil(f.daily * (f.cover + 1)))
      returning product_id into pid;

    for d in reverse 65..0 loop   -- d = days ago; d = 0 is today (morning delivery and a part day of sales)
      dd := today - d;

      -- 1. anything past its expiry date is written off (a few kg here and there)
      for b in select batch_id, current_quantity, unit_cost from batches
                where company_id = c and product_id = pid and status = 'active' and current_quantity > 0 and expiry_date < dd loop
        ts := ((dd + time '09:00') at time zone tz);
        insert into stock_transactions(company_id, batch_id, user_id, transaction_type, quantity_change, notes, created_at)
          values (c, b.batch_id, auth.uid(), 'waste', -b.current_quantity, 'expired', ts) returning transaction_id into txid;
        insert into waste_records(company_id, transaction_id, batch_id, user_id, wasted_quantity, waste_cost, wasted_reason, recorded_at)
          values (c, txid, b.batch_id, auth.uid(), b.current_quantity, round(b.current_quantity * coalesce(b.unit_cost, 0), 2), 'expired', ts);
        update batches set current_quantity = 0, status = 'expired' where batch_id = b.batch_id;
      end loop;

      -- 2. morning delivery when stock is low (not in the last few days for items the supplier is late with)
      select coalesce(sum(current_quantity), 0) into onhand from batches
       where company_id = c and product_id = pid and status = 'active' and expiry_date >= dd;
      if onhand <= f.daily * f.trig and d >= f.stop then
        qty := round(f.daily * f.cover - onhand, 1);
        if qty >= f.daily then
          cost := round(f.cost * (0.95 + ((d * 3 + n) % 5) / 50.0), 1);   -- 1 decimal, so quantity x cost is exact to the sen
          ts := ((dd + time '08:00') at time zone tz);
          insert into batches(company_id, product_id, vendor_id, batch_number, initial_quantity, current_quantity, unit_cost,
                              received_date, expiry_date, status)
            values (c, pid, case when (d + n) % 11 = 0 then vs[1 + (f.vend % 3)] else vid end,
                    'DEMO-' || f.sku || '-' || to_char(dd, 'MMDD'), qty, qty, cost, dd, dd + f.shelf, 'active')
            returning batch_id into bid;
          insert into stock_transactions(company_id, batch_id, user_id, transaction_type, quantity_change, notes, created_at)
            values (c, bid, auth.uid(), 'receive', qty, 'demo delivery', ts);
          onhand := onhand + qty;
        end if;
      end if;

      -- 3. the day's sales in four slots (morning, lunch, afternoon, evening), oldest expiry first; Pineapple slows down this week.
      --    Today only has the morning and lunch sales so far (40% of a day), so Cost / Usage / Waste cards are not empty.
      dem_total := round(f.daily * wf[extract(dow from dd)::int + 1] * (0.85 + ((d * 7 + n) % 7) / 20.0)
                         * case when f.sku = 'FR-PNP' and d >= 1 and d <= 6 then 0.35 else 1 end
                         * case when d = 0 then 0.8 else 1 end, 1);
      for sl in 1..4 loop
        continue when d = 0 and sl > 2;
        dem := round(dem_total * sw[sl], 1);
        ts := least(((dd + st[sl]) at time zone tz), now());
        for b in select batch_id, current_quantity from batches
                  where company_id = c and product_id = pid and status = 'active' and current_quantity > 0 and expiry_date >= dd
                  order by expiry_date, received_date, batch_id loop
          exit when dem <= 0;
          take := least(b.current_quantity, dem);
          insert into stock_transactions(company_id, batch_id, user_id, transaction_type, quantity_change, notes, created_at)
            values (c, b.batch_id, auth.uid(), 'usage', -take, 'demo sales', ts);
          update batches set current_quantity = current_quantity - take,
                 status = case when current_quantity - take <= 0 then 'depleted' else status end
           where batch_id = b.batch_id;
          dem := dem - take;
        end loop;
      end loop;

      -- 4. now and then a small amount is spoiled (bruised, dropped)
      if d >= 1 and (d * 5 + n) % 23 = 0 then
        select batch_id, current_quantity, unit_cost into b from batches
         where company_id = c and product_id = pid and status = 'active' and current_quantity > 1 and expiry_date >= dd
         order by expiry_date limit 1;
        if found then
          qty := round(least(b.current_quantity - 0.5, 0.6 + ((d + n) % 4) * 0.3), 1);
          ts := ((dd + time '16:30') at time zone tz);
          insert into stock_transactions(company_id, batch_id, user_id, transaction_type, quantity_change, notes, created_at)
            values (c, b.batch_id, auth.uid(), 'waste', -qty, 'spoiled', ts) returning transaction_id into txid;
          insert into waste_records(company_id, transaction_id, batch_id, user_id, wasted_quantity, waste_cost, wasted_reason, recorded_at)
            values (c, txid, b.batch_id, auth.uid(), qty, round(qty * coalesce(b.unit_cost, 0), 2), 'spoiled', ts);
          update batches set current_quantity = current_quantity - qty where batch_id = b.batch_id;
        end if;
      end if;
    end loop;

    n := n + 1;
  end loop;

  perform refresh_alerts();
  return n;
end $$;

grant execute on function seed_demo_fruit_shop() to authenticated;
