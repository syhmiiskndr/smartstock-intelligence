-- SmartStock Intelligence — 0010 company recipes (safe to re-run). Run AFTER 0009.
--
-- Each company keeps its own recipes (its own SOP). A recipe lists the products it uses and how much of each,
-- in that product's own unit (products in kg: 500 g banana is saved as 0.5).
--
--   recipes             one row per recipe, per company ("Banana cake", makes 1 cake)
--   recipe_ingredients  what one recipe uses: product + quantity
--
-- Who can do what (same idea as products):
--   everyone in the company   reads its own recipes, and can cook one with use_recipe()
--   owner / admin             adds, changes and removes recipes with save_recipe() / delete_recipe()
--   other companies           never see them (company_id = auth_company_id(), like every other table)
-- There is no direct insert/update from the app: writes go through the functions below, which check
-- the role and that every product belongs to the caller's own company.
--
--   save_recipe(p_recipe, p_name, p_servings, p_items, p_notes)  create (p_recipe null) or replace a recipe
--        p_items = '[{"product_id": 12, "quantity": 0.5}, ...]'
--   delete_recipe(p_recipe)                                      soft delete (kept for history)
--   use_recipe(p_recipe, p_times)                                take stock out for every ingredient x p_times,
--        oldest expiry first (record_usage). All or nothing: if one ingredient is short, nothing is taken.
--        The stock transactions carry the note "Recipe: <name> x<times>".

-- ---------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------
create table if not exists recipes (
  recipe_id   bigint generated always as identity primary key,
  company_id  bigint not null references companies(company_id),
  recipe_name text   not null check (length(trim(recipe_name)) between 1 and 80),
  servings    numeric not null default 1 check (servings > 0),
  notes       text,
  created_by  uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
-- one live recipe per name per company (two companies can both have "Banana cake")
create unique index if not exists recipes_company_name_uq on recipes (company_id, lower(trim(recipe_name))) where deleted_at is null;

create table if not exists recipe_ingredients (
  ingredient_id bigint generated always as identity primary key,
  recipe_id     bigint not null references recipes(recipe_id) on delete cascade,
  company_id    bigint not null references companies(company_id),
  product_id    bigint not null references products(product_id),
  quantity      numeric not null check (quantity > 0),
  unique (recipe_id, product_id)
);
create index if not exists recipe_ingredients_recipe_idx on recipe_ingredients (recipe_id);

-- ---------------------------------------------------------------------
-- 2. Row Level Security: read own company only; no direct writes
-- ---------------------------------------------------------------------
alter table recipes enable row level security;
alter table recipe_ingredients enable row level security;

drop policy if exists recipes_select on recipes;
create policy recipes_select on recipes for select to authenticated using (company_id = auth_company_id());
drop policy if exists recipe_ingredients_select on recipe_ingredients;
create policy recipe_ingredients_select on recipe_ingredients for select to authenticated using (company_id = auth_company_id());

revoke insert, update, delete, truncate on recipes, recipe_ingredients from anon, authenticated;
grant select on recipes, recipe_ingredients to authenticated;

-- ---------------------------------------------------------------------
-- 3. Audit: recipe changes are logged in audit_logs (who, when, old/new). The activity feed (audit_feed) does not list them yet.
-- ---------------------------------------------------------------------
drop trigger if exists trg_audit on recipes;
create trigger trg_audit after insert or update or delete on recipes for each row execute function audit_row('recipe_id');

-- ---------------------------------------------------------------------
-- 4. Functions
-- ---------------------------------------------------------------------
create or replace function save_recipe(p_recipe bigint, p_name text, p_servings numeric default 1,
                                       p_items jsonb default '[]'::jsonb, p_notes text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare c bigint := _need_manager(); rid bigint := p_recipe; it jsonb; pr bigint; q numeric;
begin
  if nullif(trim(coalesce(p_name,'')),'') is null then raise exception 'recipe name is required'; end if;
  if coalesce(p_servings, 1) <= 0 then raise exception 'servings must be > 0'; end if;
  if jsonb_typeof(coalesce(p_items,'null'::jsonb)) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'a recipe needs at least one ingredient'; end if;

  if rid is null then
    insert into recipes(company_id, recipe_name, servings, notes, created_by)
      values (c, trim(p_name), coalesce(p_servings,1), nullif(trim(coalesce(p_notes,'')),''), auth.uid()) returning recipe_id into rid;
  else
    update recipes set recipe_name = trim(p_name), servings = coalesce(p_servings,1),
           notes = nullif(trim(coalesce(p_notes,'')),''), updated_at = now()
     where recipe_id = rid and company_id = c and deleted_at is null;
    if not found then raise exception 'recipe not found'; end if;
    delete from recipe_ingredients where recipe_id = rid;
  end if;

  for it in select * from jsonb_array_elements(p_items) loop
    pr := nullif(it->>'product_id','')::bigint;
    q  := nullif(it->>'quantity','')::numeric;
    if q is null or q <= 0 then raise exception 'every ingredient needs a quantity > 0'; end if;
    if not exists (select 1 from products where product_id = pr and company_id = c and deleted_at is null) then
      raise exception 'product % not found in your company', pr; end if;
    insert into recipe_ingredients(recipe_id, company_id, product_id, quantity) values (rid, c, pr, q)
      on conflict (recipe_id, product_id) do update set quantity = recipe_ingredients.quantity + excluded.quantity;
  end loop;
  return rid;
exception when unique_violation then
  raise exception 'a recipe called "%" already exists', trim(p_name);
end $$;

create or replace function delete_recipe(p_recipe bigint) returns void
language plpgsql security definer set search_path = public as $$
declare c bigint := _need_manager();
begin
  update recipes set deleted_at = now(), updated_at = now() where recipe_id = p_recipe and company_id = c and deleted_at is null;
  if not found then raise exception 'recipe not found'; end if;
end $$;

-- returns [{product_id, product_name, quantity, unit}] of what was taken out
create or replace function use_recipe(p_recipe bigint, p_times numeric default 1) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c bigint := _need_member(); r recipes; i record; need numeric; avail numeric; short text := ''; note text; out jsonb := '[]'::jsonb;
begin
  if p_times is null or p_times <= 0 or p_times > 1000 then raise exception 'times must be between 0 and 1000'; end if;
  select * into r from recipes where recipe_id = p_recipe and company_id = c and deleted_at is null;
  if not found then raise exception 'recipe not found'; end if;

  -- check everything first so the message names every short ingredient
  for i in select ri.product_id, ri.quantity, p.product_name, p.unit_of_measure
             from recipe_ingredients ri join products p on p.product_id = ri.product_id
            where ri.recipe_id = r.recipe_id and p.deleted_at is null order by p.product_name loop
    need := i.quantity * p_times;
    select coalesce(sum(current_quantity),0) into avail from batches
      where company_id = c and product_id = i.product_id and status = 'active' and deleted_at is null
        and (expiry_date is null or expiry_date >= current_date);
    if avail < need then short := short || format('%s%s: need %s %s, have %s', case when short = '' then '' else '; ' end,
                                                  i.product_name, need, coalesce(i.unit_of_measure,''), avail); end if;
  end loop;
  if short <> '' then raise exception 'not enough stock for %: %', r.recipe_name, short; end if;

  note := format('Recipe: %s x%s', r.recipe_name, p_times);
  for i in select ri.product_id, ri.quantity, p.product_name, p.unit_of_measure
             from recipe_ingredients ri join products p on p.product_id = ri.product_id
            where ri.recipe_id = r.recipe_id and p.deleted_at is null order by p.product_name loop
    perform record_usage(i.product_id, i.quantity * p_times, note, false);
    out := out || jsonb_build_object('product_id', i.product_id, 'product_name', i.product_name,
                                     'quantity', i.quantity * p_times, 'unit', i.unit_of_measure);
  end loop;
  if jsonb_array_length(out) = 0 then raise exception 'this recipe has no ingredients'; end if;
  return out;
end $$;

revoke all on function save_recipe(bigint,text,numeric,jsonb,text), delete_recipe(bigint), use_recipe(bigint,numeric) from public, anon;
grant execute on function save_recipe(bigint,text,numeric,jsonb,text), delete_recipe(bigint), use_recipe(bigint,numeric) to authenticated;
