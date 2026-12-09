-- 004 · Common helpers, settings, catalog import from POS exports, recipe validation and versioned publication.
-- Vendor-independent: a POS is only a source_system code (e.g. 'donau'); see bar/DECISIONS.md D-001.

comment on table bar_private.pos_sync_batches is 'DEPRECATED (D-001): Donau agent suspended. Not used by the application.';
comment on table bar_private.pos_staged_lines is 'DEPRECATED (D-001): Donau agent suspended. Not used by the application.';
comment on table bar_private.pos_line_reviews is 'DEPRECATED (D-001): Donau agent suspended. Not used by the application.';

create table bar_private.settings (
 key text primary key check (key ~ '^[a-z0-9_]+$'),
 value jsonb not null,
 updated_at timestamptz not null default now()
);
insert into bar_private.settings(key,value) values
 ('timezone','"Europe/Bucharest"'),
 ('business_day_cutoff','"05:00"'),
 ('amount_tolerance_ron','0.05');

create table bar_private.import_issues (
 id bigint generated always as identity primary key,
 batch_kind text not null check (batch_kind in ('catalog','sales','invoice')),
 batch_id uuid not null,
 row_ref text,
 severity text not null check (severity in ('blocking','warning','info')),
 code text not null,
 message text not null,
 created_at timestamptz not null default clock_timestamp()
);
create index import_issues_batch_idx on bar_private.import_issues(batch_kind,batch_id);

alter table bar_private.categories add column analysis_group text not null default 'bar' check (analysis_group in ('bar','concessions'));
alter table bar_private.products add column consumes_stock boolean not null default true;
alter table bar_private.recipe_versions add column published_by uuid references bar_private.members, add column published_at timestamptz;

-- Helpers -------------------------------------------------------------------------------------------
create function bar_private.require_member(p_actor uuid, p_roles text[]) returns uuid
language plpgsql stable security invoker set search_path = pg_catalog as $$
declare r text;
begin
 select role into r from bar_private.members where id = p_actor and active;
 if r is null then raise exception 'Utilizator Bar inactiv sau necunoscut'; end if;
 if r <> 'admin' and not (r = any(p_roles)) then raise exception 'Rolul % nu are drept pentru această operație', r; end if;
 return p_actor;
end $$;

create function bar_private.audit(p_actor uuid, p_action text, p_type text, p_id text, p_details jsonb default '{}'::jsonb) returns void
language sql security invoker set search_path = pg_catalog as $$
 insert into bar_private.audit_log(member_id, action, entity_type, entity_id, details)
 values (p_actor, p_action, p_type, p_id, coalesce(p_details, '{}'::jsonb));
$$;

create function bar_private.setting_text(p_key text) returns text
language sql stable security invoker set search_path = pg_catalog as $$
 select value #>> '{}' from bar_private.settings where key = p_key;
$$;

create function bar_private.business_date(p_at timestamptz) returns date
language sql stable security invoker set search_path = pg_catalog as $$
 select ((p_at at time zone bar_private.setting_text('timezone'))
         - bar_private.setting_text('business_day_cutoff')::interval)::date;
$$;

create function bar_private.issue(p_kind text, p_batch uuid, p_row text, p_sev text, p_code text, p_msg text) returns void
language sql security invoker set search_path = pg_catalog as $$
 insert into bar_private.import_issues(batch_kind,batch_id,row_ref,severity,code,message)
 values (p_kind,p_batch,p_row,p_sev,p_code,p_msg);
$$;

create function bar_private.issue_summary(p_kind text, p_batch uuid) returns jsonb
language sql stable security invoker set search_path = pg_catalog as $$
 select jsonb_build_object(
  'blocking', count(*) filter (where severity='blocking'),
  'warning',  count(*) filter (where severity='warning'),
  'info',     count(*) filter (where severity='info'),
  'issues',   coalesce(jsonb_agg(jsonb_build_object('row',row_ref,'severity',severity,'code',code,'message',message) order by id), '[]'::jsonb))
 from bar_private.import_issues where batch_kind=p_kind and batch_id=p_batch;
$$;

-- 1 · Catalog import --------------------------------------------------------------------------------
create table bar_private.catalog_import_batches (
 id uuid primary key default gen_random_uuid(),
 source_system text not null check (source_system ~ '^[a-z0-9_]+$'),
 file_name text not null,
 file_sha256 text not null check (file_sha256 ~ '^[0-9a-f]{64}$'),
 prices_valid_from timestamptz not null,
 status text not null default 'staged' check (status in ('staged','validated','applied','rejected')),
 imported_by uuid not null references bar_private.members,
 imported_at timestamptz not null default now(),
 applied_by uuid references bar_private.members,
 applied_at timestamptz,
 unique (source_system, file_sha256)
);
create table bar_private.catalog_import_rows (
 batch_id uuid not null references bar_private.catalog_import_batches on delete cascade,
 row_no integer not null check (row_no > 0),
 external_code text not null check (length(btrim(external_code)) > 0),
 name text not null check (length(btrim(name)) > 0),
 category_name text,
 gross_ron numeric(14,2),
 vat_rate numeric(5,2),
 active boolean not null default true,
 raw jsonb not null default '{}'::jsonb,
 primary key (batch_id, row_no)
);

create function bar_private.validate_catalog_batch(p_batch uuid, p_actor uuid) returns jsonb
language plpgsql security invoker set search_path = pg_catalog as $$
declare b bar_private.catalog_import_batches; r record; blocking int;
begin
 perform bar_private.require_member(p_actor, array['finance','operations']);
 select * into b from bar_private.catalog_import_batches where id = p_batch for update;
 if b.id is null then raise exception 'Lot inexistent'; end if;
 if b.status not in ('staged','validated') then raise exception 'Lotul este %', b.status; end if;
 delete from bar_private.import_issues where batch_kind='catalog' and batch_id=p_batch;

 if not exists (select 1 from bar_private.catalog_import_rows where batch_id=p_batch) then
   perform bar_private.issue('catalog',p_batch,null,'blocking','empty','Fișierul nu conține produse');
 end if;
 for r in select external_code, string_agg(row_no::text, ',') rows from bar_private.catalog_import_rows
          where batch_id=p_batch group by external_code having count(*) > 1 loop
   perform bar_private.issue('catalog',p_batch,r.rows,'blocking','duplicate_code','Cod POS dublat: '||r.external_code);
 end loop;
 for r in select ir.*, a.product_id, p.name cur_name, pr.gross_ron cur_gross, pr.vat_rate cur_vat, pr.valid_from cur_from
          from bar_private.catalog_import_rows ir
          left join bar_private.pos_aliases a on a.source_system=b.source_system and a.external_code=ir.external_code
          left join bar_private.products p on p.id=a.product_id
          left join bar_private.product_prices pr on pr.product_id=a.product_id and pr.price_kind='standard' and pr.valid_until is null
          where ir.batch_id=p_batch order by ir.row_no loop
   if r.gross_ron is null then
     perform bar_private.issue('catalog',p_batch,r.row_no::text,'warning','no_price','Fără preț: '||r.name);
   elsif r.gross_ron < 0 then
     perform bar_private.issue('catalog',p_batch,r.row_no::text,'blocking','negative_price','Preț negativ: '||r.name);
   end if;
   if r.gross_ron is not null and r.vat_rate is null then
     perform bar_private.issue('catalog',p_batch,r.row_no::text,'blocking','no_vat','Cotă TVA lipsă: '||r.name);
   elsif r.vat_rate is not null and (r.vat_rate < 0 or r.vat_rate > 100) then
     perform bar_private.issue('catalog',p_batch,r.row_no::text,'blocking','bad_vat','Cotă TVA invalidă: '||r.name);
   end if;
   if r.product_id is null then
     perform bar_private.issue('catalog',p_batch,r.row_no::text,'info','new_product','Produs nou: '||r.name);
   else
     if r.cur_name is distinct from r.name then
       perform bar_private.issue('catalog',p_batch,r.row_no::text,'warning','renamed',format('Denumire schimbată: „%s” → „%s”', r.cur_name, r.name));
     end if;
     if r.gross_ron is not null and (r.cur_gross is distinct from r.gross_ron or r.cur_vat is distinct from r.vat_rate) then
       if r.cur_from is not null and r.cur_from >= b.prices_valid_from then
         perform bar_private.issue('catalog',p_batch,r.row_no::text,'blocking','price_date',format('%s: prețul curent este valabil din %s; data noului preț trebuie să fie ulterioară', r.name, r.cur_from));
       else
         perform bar_private.issue('catalog',p_batch,r.row_no::text,'info','price_change',format('%s: %s → %s lei', r.name, coalesce(r.cur_gross::text,'—'), r.gross_ron));
       end if;
     end if;
   end if;
 end loop;

 select count(*) into blocking from bar_private.import_issues where batch_kind='catalog' and batch_id=p_batch and severity='blocking';
 update bar_private.catalog_import_batches set status = case when blocking=0 then 'validated' else 'staged' end where id=p_batch;
 perform bar_private.audit(p_actor,'catalog.validate','catalog_import',p_batch::text,jsonb_build_object('blocking',blocking));
 return bar_private.issue_summary('catalog',p_batch);
end $$;

create function bar_private.apply_catalog_batch(p_batch uuid, p_actor uuid) returns jsonb
language plpgsql security invoker set search_path = pg_catalog as $$
declare b bar_private.catalog_import_batches; r record; pid uuid; cid uuid; summary jsonb;
        created int := 0; renamed int := 0; repriced int := 0;
begin
 perform bar_private.require_member(p_actor, array['finance','operations']);
 summary := bar_private.validate_catalog_batch(p_batch, p_actor);
 select * into b from bar_private.catalog_import_batches where id=p_batch for update;
 if b.status <> 'validated' then raise exception 'Lotul are erori blocante: %', summary->'issues'; end if;

 for r in select * from bar_private.catalog_import_rows where batch_id=p_batch order by row_no loop
   select product_id into pid from bar_private.pos_aliases where source_system=b.source_system and external_code=r.external_code;
   if pid is null then
     cid := null;
     if r.category_name is not null and length(btrim(r.category_name)) > 0 then
       select id into cid from bar_private.categories where lower(name)=lower(btrim(r.category_name));
       if cid is null then
         insert into bar_private.categories(code,name) values ('cat-'||substr(md5(lower(btrim(r.category_name))),1,10), btrim(r.category_name)) returning id into cid;
       end if;
     else
       select id into cid from bar_private.categories where code='uncategorized';
       if cid is null then insert into bar_private.categories(code,name) values ('uncategorized','Necategorizat') returning id into cid; end if;
     end if;
     insert into bar_private.products(sku,name,category_id,active,kind)
     values (b.source_system||'-'||r.external_code, btrim(r.name), cid, r.active, 'direct') returning id into pid;
     insert into bar_private.pos_aliases(source_system,external_code,product_id) values (b.source_system,r.external_code,pid);
     created := created + 1;
   else
     update bar_private.products set name=btrim(r.name), active=r.active
      where id=pid and (name is distinct from btrim(r.name) or active is distinct from r.active);
     if found then renamed := renamed + 1; end if;
   end if;
   if r.gross_ron is not null and not exists (
       select 1 from bar_private.product_prices where product_id=pid and price_kind='standard' and valid_until is null
         and gross_ron=r.gross_ron and vat_rate is not distinct from r.vat_rate) then
     update bar_private.product_prices set valid_until=b.prices_valid_from
      where product_id=pid and price_kind='standard' and valid_until is null;
     insert into bar_private.product_prices(product_id,price_kind,gross_ron,vat_rate,valid_from)
     values (pid,'standard',r.gross_ron,r.vat_rate,b.prices_valid_from);
     repriced := repriced + 1;
   end if;
 end loop;
 update bar_private.catalog_import_batches set status='applied', applied_by=p_actor, applied_at=now() where id=p_batch;
 perform bar_private.audit(p_actor,'catalog.apply','catalog_import',p_batch::text,
   jsonb_build_object('created',created,'updated',renamed,'prices',repriced));
 return jsonb_build_object('created',created,'updated',renamed,'prices',repriced);
end $$;

-- 2 · Recipe validation and versioning -------------------------------------------------------------
create or replace function bar_private.guard_recipe_version() returns trigger
language plpgsql security invoker set search_path=pg_catalog as $$
begin
 if tg_op='DELETE' then
   if old.status='published' then raise exception 'Published recipe cannot be deleted'; end if;
   return old;
 end if;
 if tg_op='INSERT' and new.status='published' then raise exception 'Create draft first'; end if;
 if tg_op='UPDATE' then
   if old.status='published' and (new.id,new.product_id,new.version_no,new.status,new.valid_from,new.source_ref,new.created_at,new.published_by,new.published_at)
      is distinct from (old.id,old.product_id,old.version_no,old.status,old.valid_from,old.source_ref,old.created_at,old.published_by,old.published_at)
   then raise exception 'Published recipe is immutable except end date'; end if;
   if old.status='published' and old.valid_until is not null and new.valid_until is distinct from old.valid_until then raise exception 'Closed recipe cannot be changed'; end if;
   if old.status='draft' and new.status='published' and not exists(select 1 from bar_private.recipe_lines where recipe_id=old.id) then raise exception 'Empty recipe'; end if;
 end if;
 return new;
end $$;

create function bar_private.create_recipe_draft(p_product uuid, p_actor uuid, p_source_ref text default null) returns uuid
language plpgsql security invoker set search_path = pg_catalog as $$
declare rid uuid; base uuid; n int;
begin
 perform bar_private.require_member(p_actor, array['finance','operations']);
 perform 1 from bar_private.products where id=p_product for update;
 if not found then raise exception 'Produs inexistent'; end if;
 if exists (select 1 from bar_private.recipe_versions where product_id=p_product and status='draft') then
   raise exception 'Există deja o ciornă de rețetă pentru acest produs';
 end if;
 select coalesce(max(version_no),0)+1 into n from bar_private.recipe_versions where product_id=p_product;
 select id into base from bar_private.recipe_versions where product_id=p_product and status='published'
  order by valid_from desc limit 1;
 insert into bar_private.recipe_versions(product_id,version_no,source_ref) values (p_product,n,p_source_ref) returning id into rid;
 if base is not null then
   insert into bar_private.recipe_lines(recipe_id,stock_item_id,quantity_base)
   select rid, stock_item_id, quantity_base from bar_private.recipe_lines where recipe_id=base;
 end if;
 perform bar_private.audit(p_actor,'recipe.draft','recipe',rid::text,jsonb_build_object('product',p_product,'version',n,'copied_from',base));
 return rid;
end $$;

create function bar_private.validate_recipe(p_recipe uuid)
returns table(severity text, code text, message text)
language plpgsql stable security invoker set search_path = pg_catalog as $$
declare v bar_private.recipe_versions; p bar_private.products;
begin
 select * into v from bar_private.recipe_versions where id=p_recipe;
 if v.id is null then raise exception 'Rețetă inexistentă'; end if;
 select * into p from bar_private.products where id=v.product_id;
 if not exists (select 1 from bar_private.recipe_lines where recipe_id=p_recipe) then
   severity:='blocking'; code:='empty'; message:='Rețeta nu are ingrediente'; return next;
 end if;
 if not p.consumes_stock then
   severity:='warning'; code:='no_stock_product'; message:='Produsul este marcat fără consum de stoc; rețeta nu va fi folosită'; return next;
 end if;
 if not p.active then
   severity:='warning'; code:='inactive_product'; message:='Produsul este inactiv'; return next;
 end if;
 return query
  select 'blocking'::text, 'inactive_item'::text, 'Ingredient inactiv: '||s.name
  from bar_private.recipe_lines l join bar_private.stock_items s on s.id=l.stock_item_id
  where l.recipe_id=p_recipe and not s.active;
 return query
  select 'warning'::text, 'unusual_quantity'::text, format('Cantitate neobișnuită: %s %s %s', s.name, l.quantity_base, s.base_unit)
  from bar_private.recipe_lines l join bar_private.stock_items s on s.id=l.stock_item_id
  where l.recipe_id=p_recipe and ((s.dimension in ('mass','volume') and l.quantity_base > 2000) or (s.dimension='count' and l.quantity_base > 24));
 if to_regclass('bar_private.stock_balances') is not null then
   return query execute
   'select ''warning''::text, ''no_cost''::text, ''Ingredient fără cost (nicio recepție): ''||s.name
      from bar_private.recipe_lines l join bar_private.stock_items s on s.id=l.stock_item_id
      left join bar_private.stock_balances b on b.stock_item_id=l.stock_item_id
     where l.recipe_id=$1 and coalesce(b.avg_unit_cost,0)=0' using p_recipe;
 end if;
end $$;

create function bar_private.publish_recipe(p_recipe uuid, p_valid_from timestamptz, p_actor uuid) returns jsonb
language plpgsql security invoker set search_path = pg_catalog as $$
declare v bar_private.recipe_versions; prev bar_private.recipe_versions; issues jsonb;
begin
 perform bar_private.require_member(p_actor, array['finance','operations']);
 select * into v from bar_private.recipe_versions where id=p_recipe for update;
 if v.id is null then raise exception 'Rețetă inexistentă'; end if;
 if v.status <> 'draft' then raise exception 'Doar o ciornă poate fi publicată'; end if;
 perform 1 from bar_private.products where id=v.product_id for update;
 select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into issues from bar_private.validate_recipe(p_recipe) x;
 if exists (select 1 from jsonb_array_elements(issues) e where e->>'severity'='blocking') then
   raise exception 'Rețeta are erori blocante: %', issues;
 end if;
 select * into prev from bar_private.recipe_versions
  where product_id=v.product_id and status='published' and valid_until is null for update;
 if prev.id is not null then
   if prev.valid_from >= p_valid_from then
     raise exception 'Versiunea curentă (v%) este valabilă din %; noua versiune trebuie să înceapă după', prev.version_no, prev.valid_from;
   end if;
   update bar_private.recipe_versions set valid_until=p_valid_from where id=prev.id;
 end if;
 update bar_private.recipe_versions set status='published', valid_from=p_valid_from, published_by=p_actor, published_at=now() where id=p_recipe;
 perform bar_private.audit(p_actor,'recipe.publish','recipe',p_recipe::text,
   jsonb_build_object('product',v.product_id,'version',v.version_no,'valid_from',p_valid_from,'closed',prev.id,'warnings',issues));
 return jsonb_build_object('recipe',p_recipe,'version',v.version_no,'closed_previous',prev.id,'warnings',issues);
end $$;

create function bar_private.recipe_at(p_product uuid, p_at timestamptz) returns uuid
language sql stable security invoker set search_path = pg_catalog as $$
 select id from bar_private.recipe_versions
  where product_id=p_product and status='published' and valid_from <= p_at and (valid_until is null or valid_until > p_at)
  limit 1;
$$;

-- Deny-by-default for everything created so far.
do $$ declare t record; begin
 for t in select tablename from pg_tables where schemaname='bar_private' loop
   execute format('alter table bar_private.%I enable row level security', t.tablename);
 end loop;
end $$;
revoke all on all tables in schema bar_private from public, anon, authenticated, service_role;
revoke all on all sequences in schema bar_private from public, anon, authenticated, service_role;
revoke all on all functions in schema bar_private from public, anon, authenticated, service_role;
