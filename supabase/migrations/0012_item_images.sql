-- 0012: item pictures. A product can have a picture (the sticker shown in the stock room).
--   * products.image_url : a PATH, not a full URL, so it survives the move to another Supabase project.
--       'companyId/file.png'  -> object in the public bucket item-images
--       '/stickers/x.png'     -> file shipped with the web app (used for the demo fruits)
--   * product_overview exposes it (new column added last, as a view replace requires).
--   * bucket item-images : public read (stickers are not sensitive; the URL is served from the CDN), at most 200 KB each, png/webp.
--     Only an owner/admin can add, see or delete pictures, and only inside the folder named after their own company id.
-- Safe to run twice. Nothing is deleted or changed in existing rows.
-- Undo (if ever needed): drop the three policies, delete the bucket in the dashboard, then
--   create or replace view product_overview as the 0002 definition, and alter table products drop column image_url;

alter table products add column if not exists image_url text;
alter table products drop constraint if exists products_image_url_len;
alter table products add constraint products_image_url_len check (image_url is null or length(image_url) <= 300);

create or replace view product_overview with (security_invoker = true) as
select p.product_id, p.company_id, p.sku, p.product_name, p.category_id, p.unit_of_measure,
       p.min_stock_threshold, p.capacity, p.selling_price, p.shelf_life_days,
       coalesce(s.on_hand, 0) as on_hand,
       s.next_expiry,
       coalesce(u.avg_daily_use, 0) as avg_daily_use,
       case when coalesce(u.avg_daily_use,0) > 0 then round(coalesce(s.on_hand,0) / u.avg_daily_use, 1) end as days_left,
       case when coalesce(s.on_hand,0) <= 0 then 'out'
            when coalesce(s.on_hand,0) < coalesce(p.min_stock_threshold,0) then 'low'
            when s.next_expiry is not null and s.next_expiry <= current_date + 3 then 'expiring'
            else 'ok' end as stock_status,
       p.image_url
  from products p
  left join lateral (
    select sum(b.current_quantity) as on_hand, min(b.expiry_date) filter (where b.current_quantity > 0) as next_expiry
      from batches b
     where b.product_id = p.product_id and b.status = 'active' and b.deleted_at is null
       and (b.expiry_date is null or b.expiry_date >= current_date)) s on true
  left join lateral (
    select -sum(t.quantity_change) / 14.0 as avg_daily_use
      from stock_transactions t join batches b2 on b2.batch_id = t.batch_id
     where b2.product_id = p.product_id and t.transaction_type = 'usage'
       and t.created_at >= now() - interval '14 days') u on true
 where p.deleted_at is null;
grant select on product_overview to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('item-images', 'item-images', true, 204800, array['image/png', 'image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "item images: managers add to own company" on storage.objects;
create policy "item images: managers add to own company" on storage.objects for insert to authenticated
  with check (bucket_id = 'item-images' and is_manager() and (storage.foldername(name))[1] = auth_company_id()::text);

-- deleting a picture also needs to see it, so managers get a read policy for their own folder (staff read pictures through the public URL)
drop policy if exists "item images: managers see own company" on storage.objects;
create policy "item images: managers see own company" on storage.objects for select to authenticated
  using (bucket_id = 'item-images' and is_manager() and (storage.foldername(name))[1] = auth_company_id()::text);

drop policy if exists "item images: managers delete from own company" on storage.objects;
create policy "item images: managers delete from own company" on storage.objects for delete to authenticated
  using (bucket_id = 'item-images' and is_manager() and (storage.foldername(name))[1] = auth_company_id()::text);
