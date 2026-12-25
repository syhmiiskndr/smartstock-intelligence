-- 0018: suppliers are never guessed, and a removed supplier can no longer be ordered from.
--   1. forecast: an item nobody has delivered gets no vendor (before: the company's first vendor), so no draft/auto order
--   2. forecast: a removed supplier is not picked
--   3. purchase orders: refused for a removed supplier
-- Patches the live functions in place. Safe to run more than once.
do $$
declare fn regprocedure; def text;
begin
  select p.oid::regprocedure into fn from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = '_generate_forecasts_core';
  if fn is null then raise exception '_generate_forecasts_core not found: run 0010 first'; end if;
  def := pg_get_functiondef(fn);
  def := regexp_replace(def, 'if vid is null then\s+select v\.vendor_id[^;]+order by v\.vendor_id limit 1;\s+end if;\s*', '');
  if def !~ 'v\.deleted_at is null' then
    def := regexp_replace(def, 'where v\.company_id = c and v\.vendor_id = \(', 'where v.company_id = c and v.deleted_at is null and v.vendor_id = (');
  end if;
  if def ~ 'order by v\.vendor_id limit 1' or def !~ 'v\.deleted_at is null' then
    raise exception 'the forecast function looks different from 0010; nothing was changed'; end if;
  execute def;

  fn := '_create_po(bigint,uuid,bigint,jsonb,text)'::regprocedure;
  def := pg_get_functiondef(fn);
  if def !~ 'deleted_at is null' then
    def := regexp_replace(def, 'where vendor_id = p_vendor and company_id = p_company;',
                               'where vendor_id = p_vendor and company_id = p_company and deleted_at is null;');
    if def !~ 'deleted_at is null' then raise exception '_create_po looks different; nothing was changed'; end if;
    execute def;
  end if;
end $$;
