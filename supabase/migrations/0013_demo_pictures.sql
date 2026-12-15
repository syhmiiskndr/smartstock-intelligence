-- =====================================================================
-- SmartStock Intelligence — 0013 pictures for the 10 demo fruits (ADDITIVE, safe to re-run)
-- Run AFTER 0012. The sticker files ship with the web app (public/stickers/<sku>.png), so image_url holds the path '/stickers/FR-APL.png'.
-- seed_demo_fruit_shop() (used by "Reset demo data" and "Load sample data") is not touched: a trigger gives the demo skus their picture
-- when the row is inserted, so the pictures survive every reset. Items that already have a picture are never changed.
-- =====================================================================
create or replace function demo_picture() returns trigger language plpgsql as $$
begin
  if new.image_url is null and new.sku in ('FR-APL','FR-ORG','FR-BNN','FR-WML','FR-PPY','FR-MNG','FR-GRP','FR-STR','FR-PNP','FR-GVA') then
    new.image_url := '/stickers/' || new.sku || '.png';
  end if;
  return new;
end $$;

drop trigger if exists products_demo_picture on products;
create trigger products_demo_picture before insert on products for each row execute function demo_picture();

-- demo items that exist today
update products set image_url = '/stickers/' || sku || '.png'
 where image_url is null and sku in ('FR-APL','FR-ORG','FR-BNN','FR-WML','FR-PPY','FR-MNG','FR-GRP','FR-STR','FR-PNP','FR-GVA');
