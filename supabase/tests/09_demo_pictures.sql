-- run after 08 (needs 0012 and 0013 applied before the earlier tests seed their demo shops; 08 gives one item its own picture, which is left alone)
\echo == demo pictures
reset role;
select count(*) = 0 as no_demo_item_without_its_picture from products
 where sku in ('FR-APL','FR-ORG','FR-BNN','FR-WML','FR-PPY','FR-MNG','FR-GRP','FR-STR','FR-PNP','FR-GVA') and (image_url is null or (image_url like '/stickers/%' and image_url <> '/stickers/' || sku || '.png'));
select company_id as c from companies order by company_id limit 1 \gset
insert into products(company_id, sku, product_name, unit_of_measure) values (:c, 'FR-APL', 'T-demo-sku', 'kg'), (:c, 'FR-ZZZ', 'T-other-sku', 'kg');
insert into products(company_id, sku, product_name, unit_of_measure, image_url) values (:c, 'FR-GRP', 'T-own-picture', 'kg', 'x/own.png');
select (select image_url from products where product_name = 'T-demo-sku') = '/stickers/FR-APL.png' as new_demo_sku_gets_picture,
       (select image_url from products where product_name = 'T-other-sku') is null as other_sku_untouched,
       (select image_url from products where product_name = 'T-own-picture') = 'x/own.png' as existing_picture_kept;
