-- 0019: receiving an order records what actually arrived (quantity, unit price, expiry date).
--   p_lines (optional): [{"product_id":1,"quantity":8,"unit_cost":3,"expiry_date":"2027-01-02"}]
--   Without p_lines, or for a field left out, the ordered value is used. A short delivery still closes the order.
-- Safe to run more than once.
drop function if exists receive_purchase_order(bigint);

create or replace function receive_purchase_order(p_po bigint, p_lines jsonb default null) returns int
language plpgsql security definer set search_path = public as $$
declare c bigint := _need_manager(); po purchase_orders; it record; l jsonb; n int := 0; cost numeric; exp date;
begin
  select * into po from purchase_orders where po_id = p_po and company_id = c for update;
  if not found then raise exception 'order not found'; end if;
  if po.status <> 'ordered' then raise exception 'order is already %', po.status; end if;
  for it in select * from purchase_order_items where po_id = p_po loop
    select x into l from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) x
     where (x->>'product_id')::bigint = it.product_id limit 1;
    cost := coalesce((l->>'unit_cost')::numeric, it.unit_cost);
    exp := (l->>'expiry_date')::date;
    if cost < 0 then raise exception 'price cannot be negative'; end if;
    if exp < current_date then raise exception 'expiry date is in the past'; end if;
    perform _create_batch(c, it.product_id, po.vendor_id, coalesce((l->>'quantity')::numeric, it.quantity),
                          cost, exp, auth.uid(),
                          -- Activity reads "ordered N" to show short or extra
                          'PO #' || p_po || case when coalesce((l->>'quantity')::numeric, it.quantity) <> it.quantity
                                                 then ', ordered ' || trim_scale(it.quantity) else '' end);
    n := n + 1;
  end loop;
  update purchase_orders set status = 'received', received_at = now() where po_id = p_po;
  return n;
end $$;

revoke execute on function receive_purchase_order(bigint, jsonb) from public, anon;
grant execute on function receive_purchase_order(bigint, jsonb) to authenticated;
