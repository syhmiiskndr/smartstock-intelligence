-- Activity page detail: stock movements also return batch, supplier, expiry, note and unit cost.
-- Only replaces the read-only function audit_feed(); no tables or data change. Safe to run again.
create or replace function audit_feed(p_limit int default 60, p_before timestamptz default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c bigint := _need_manager(); lim int := least(greatest(coalesce(p_limit, 60), 1), 200);
        -- same rule as the rest of the app: admins see costs only when the owner allows it
        fin boolean := can_see_finance();
begin
  return coalesce((
    select jsonb_agg(x.e order by x.ts desc) from (select u.ts, u.e from (
      select * from (
        select t.created_at ts, jsonb_build_object('at', t.created_at, 'uid', t.user_id, 'who', coalesce(pf.full_name, 'System'), 'src', 'stock',
               'type', t.transaction_type, 'qty', abs(t.quantity_change), 'unit', p.unit_of_measure, 'product', p.product_name, 'pid', p.product_id,
               'batch', b.batch_number, 'vendor', v.vendor_name, 'expiry', b.expiry_date, 'note', t.notes,
               'cost', case when fin then b.unit_cost end) e
          from stock_transactions t join batches b on b.batch_id = t.batch_id join products p on p.product_id = b.product_id
          left join vendors v on v.vendor_id = b.vendor_id
          left join profiles pf on pf.user_id = t.user_id
         where t.company_id = c and (p_before is null or t.created_at < p_before)
         order by t.created_at desc limit lim) s
      union all
      select * from (
        select al.created_at ts, jsonb_build_object('at', al.created_at, 'uid', al.user_id,
               'who', coalesce(pf.full_name, case when al.user_id is null then 'SmartStock AI' else 'Former member' end), 'src', 'audit',
               'table', al.table_name, 'action', al.action, 'id', al.record_id,
               'name', coalesce(al.new_value->>'product_name', al.old_value->>'product_name', al.new_value->>'vendor_name', al.old_value->>'vendor_name'),
               'data', case when al.table_name in ('approvals', 'purchase_orders', 'stock_in_requests') then coalesce(al.new_value, al.old_value) end,
               'changes', case when al.action = 'UPDATE' then (
                   select jsonb_object_agg(n.key, jsonb_build_object('old', o.value, 'new', n.value))
                     from jsonb_each(al.new_value) n join jsonb_each(al.old_value) o on o.key = n.key
                    where n.value is distinct from o.value
                      and n.key not in ('updated_at', 'created_at', 'generated_at', 'decided_at', 'received_at', 'reviewed_at')) end) e
          from audit_logs al left join profiles pf on pf.user_id = al.user_id
         where al.company_id = c and (p_before is null or al.created_at < p_before)
           and al.table_name in ('products', 'vendors', 'purchase_orders', 'approvals', 'company_settings', 'stock_in_requests')
           and (al.action <> 'UPDATE' or exists (
                 select 1 from jsonb_each(al.new_value) n join jsonb_each(al.old_value) o on o.key = n.key
                  where n.value is distinct from o.value
                    and n.key not in ('updated_at', 'created_at', 'generated_at', 'decided_at', 'received_at', 'reviewed_at')))
         order by al.created_at desc limit lim) a
      union all
      select * from (
        select k.done_at ts, jsonb_build_object('at', k.done_at, 'uid', k.done_by, 'who', coalesce(pf.full_name, 'System'), 'src', 'task',
               'kind', k.kind, 'title', k.title, 'pid', k.product_id, 'product', p.product_name) e
          from tasks k left join profiles pf on pf.user_id = k.done_by left join products p on p.product_id = k.product_id
         where k.company_id = c and k.status = 'done' and k.done_by is not null and k.done_at is not null
           and (p_before is null or k.done_at < p_before)
         order by k.done_at desc limit lim) tk
    ) u order by u.ts desc limit lim) x
  ), '[]'::jsonb);
end $$;
