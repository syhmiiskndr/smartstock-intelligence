-- =====================================================================
-- SmartStock Intelligence — 0016 demo piece weights (ADDITIVE, safe to re-run)
-- Run AFTER 0014 (unit_grams) and 0013 (same trigger pattern).
--
-- Live Watch deducts stock using products.unit_grams (what ONE piece weighs). The demo reset recreates the products, so the weight
-- would be lost each time. Like 0013 does for pictures, a trigger gives the two fruits Live Watch counts their weight on insert,
-- so "Reset demo data" is enough before a demo. seed_demo_fruit_shop() itself is not touched.
--   FR-ORG Oren Sunkist : 210 g (one orange weighed on a shop scale: 0.210 kg)
--   FR-APL Epal Fuji    : 137.5 g (4 apples weighed 0.55 kg)
-- Owners can still change unit_grams per product; the trigger only fills it when it is empty.
-- To undo: drop trigger products_demo_weight on products; drop function demo_weight();
-- =====================================================================

create or replace function demo_weight() returns trigger language plpgsql as $$
begin
  if new.unit_grams is null then
    new.unit_grams := case new.sku when 'FR-ORG' then 210 when 'FR-APL' then 137.5 end;
  end if;
  return new;
end $$;

drop trigger if exists products_demo_weight on products;
create trigger products_demo_weight before insert on products for each row execute function demo_weight();

update products set unit_grams = 210   where unit_grams is null and sku = 'FR-ORG';
update products set unit_grams = 137.5 where unit_grams is null and sku = 'FR-APL';
