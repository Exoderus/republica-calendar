-- Catalog foundation; all business data remains private.
create extension if not exists btree_gist with schema extensions;
create table bar_private.units (
 code text primary key, dimension text not null check(dimension in ('mass','volume','count')),
 factor_to_base numeric(18,6) not null check(factor_to_base>0),
 unique(code,dimension)
);
insert into bar_private.units values ('g','mass',1),('kg','mass',1000),('ml','volume',1),('l','volume',1000),('pcs','count',1);
create table bar_private.categories (
 id uuid primary key default gen_random_uuid(), code text not null unique,
 name text not null check(length(btrim(name))>0), active boolean not null default true
);
create table bar_private.stock_items (
 id uuid primary key default gen_random_uuid(), sku text not null unique,
 name text not null check(length(btrim(name))>0),
 dimension text not null check(dimension in ('mass','volume','count')),
 base_unit text not null, active boolean not null default true,
 reorder_point numeric(18,6) check(reorder_point>=0),
 safety_stock numeric(18,6) check(safety_stock>=0),
 foreign key(base_unit,dimension) references bar_private.units(code,dimension),
 check((dimension='mass' and base_unit='g') or (dimension='volume' and base_unit='ml') or (dimension='count' and base_unit='pcs'))
);
create table bar_private.stock_packages (
 id uuid primary key default gen_random_uuid(), stock_item_id uuid not null references bar_private.stock_items,
 name text not null, quantity_in_base_units numeric(18,6) not null check(quantity_in_base_units>0),
 unique(stock_item_id,name)
);
create table bar_private.products (
 id uuid primary key default gen_random_uuid(), sku text not null unique,
 name text not null check(length(btrim(name))>0), category_id uuid not null references bar_private.categories,
 active boolean not null default true,
 kind text not null check(kind in ('direct','prepared','combo','modifier'))
);
create table bar_private.product_prices (
 id uuid primary key default gen_random_uuid(), product_id uuid not null references bar_private.products,
 price_kind text not null default 'standard',
 gross_ron numeric(14,2) not null check(gross_ron>=0),
 vat_rate numeric(5,2) check(vat_rate between 0 and 100),
 valid_from timestamptz not null, valid_until timestamptz,
 check(valid_until is null or valid_until>valid_from),
 exclude using gist (product_id extensions.gist_uuid_ops with =, price_kind extensions.gist_text_ops with =, tstzrange(valid_from,valid_until,'[)') with &&)
);
create table bar_private.recipe_versions (
 id uuid primary key default gen_random_uuid(), product_id uuid not null references bar_private.products,
 version_no integer not null check(version_no>0), status text not null default 'draft' check(status in ('draft','published')),
 valid_from timestamptz, valid_until timestamptz,
 source_ref text, created_at timestamptz not null default now(),
 unique(product_id,version_no),
 check(status='draft' or valid_from is not null),
 check(valid_until is null or (valid_from is not null and valid_until>valid_from)),
 exclude using gist (product_id extensions.gist_uuid_ops with =, tstzrange(valid_from,valid_until,'[)') with &&) where (status='published')
);
create table bar_private.recipe_lines (
 id uuid primary key default gen_random_uuid(), recipe_id uuid not null references bar_private.recipe_versions,
 stock_item_id uuid not null references bar_private.stock_items,
 quantity_base numeric(18,6) not null check(quantity_base>0),
 unique(recipe_id,stock_item_id)
);
-- Serialize edits against publication and prohibit changes to published recipe ingredients.
create function bar_private.guard_recipe_line() returns trigger
language plpgsql security invoker set search_path=pg_catalog as $$
declare rid uuid; state text;
begin
 if tg_op='UPDATE' and new.recipe_id<>old.recipe_id then raise exception 'Cannot move recipe line'; end if;
 if tg_op='DELETE' then rid:=old.recipe_id; else rid:=new.recipe_id; end if;
 select status into state from bar_private.recipe_versions where id=rid for update;
 if state is distinct from 'draft' then raise exception 'Only draft recipe lines can change'; end if;
 if tg_op='DELETE' then return old; end if; return new;
end $$;
create trigger guard_recipe_line before insert or update or delete on bar_private.recipe_lines
for each row execute function bar_private.guard_recipe_line();
create function bar_private.guard_recipe_version() returns trigger
language plpgsql security invoker set search_path=pg_catalog as $$
begin
 if tg_op='DELETE' then
   if old.status='published' then raise exception 'Published recipe cannot be deleted'; end if;
   return old;
 end if;
 if tg_op='INSERT' and new.status='published' then raise exception 'Create draft first'; end if;
 if tg_op='UPDATE' then
   if old.status='published' and (new.id,new.product_id,new.version_no,new.status,new.valid_from,new.source_ref,new.created_at) is distinct from (old.id,old.product_id,old.version_no,old.status,old.valid_from,old.source_ref,old.created_at) then raise exception 'Published recipe is immutable except end date'; end if;
   if old.status='published' and old.valid_until is not null and new.valid_until is distinct from old.valid_until then raise exception 'Closed recipe cannot be changed'; end if;
   if old.status='draft' and new.status='published' and not exists(select 1 from bar_private.recipe_lines where recipe_id=old.id) then raise exception 'Empty recipe'; end if;
 end if;
 return new;
end $$;
create trigger guard_recipe_version before insert or update or delete on bar_private.recipe_versions
for each row execute function bar_private.guard_recipe_version();
create table bar_private.pos_aliases (
 id uuid primary key default gen_random_uuid(), source_system text not null,
 external_code text not null, product_id uuid not null references bar_private.products,
 unique(source_system,external_code)
);
do $$ declare t text; begin
 foreach t in array array['units','categories','stock_items','stock_packages','products','product_prices','recipe_versions','recipe_lines','pos_aliases'] loop
 execute format('alter table bar_private.%I enable row level security',t);
 end loop;
end $$;
revoke all on all tables in schema bar_private from public, anon, authenticated, service_role;
revoke all on all functions in schema bar_private from public, anon, authenticated, service_role;
comment on table bar_private.recipe_lines is 'Flattened ingredient quantities per sold portion, including combos; modifier substitutions require explicit POS mapping before posting.';
comment on table bar_private.product_prices is 'Catalog price history; actual POS transaction price and VAT must be snapshotted at import.';
