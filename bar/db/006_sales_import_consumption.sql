-- 006 · Vendor-independent sales import (file export today, POS API later), deduplication, validation,
-- canonical sales ledger and automatic recipe-based consumption. See bar/DECISIONS.md D-001.

create table bar_private.sales_import_batches (
 id uuid primary key default gen_random_uuid(),
 source_system text not null check (source_system ~ '^[a-z0-9_]+$'),
 channel text not null check (channel in ('file','api','manual')),
 file_name text,
 file_sha256 text check (file_sha256 ~ '^[0-9a-f]{64}$'),
 external_batch_ref text,
 period_from date not null,
 period_to date not null,
 declared_line_count integer check (declared_line_count >= 0),
 declared_gross_total numeric(14,2),
 status text not null default 'staged' check (status in ('staged','validated','posted','rejected')),
 imported_by uuid not null references bar_private.members,
 imported_at timestamptz not null default now(),
 posted_by uuid references bar_private.members,
 posted_at timestamptz,
 result jsonb,
 check (period_to >= period_from and period_to - period_from <= 31),
 check (channel <> 'file' or file_sha256 is not null),
 unique (source_system, file_sha256),
 unique (source_system, external_batch_ref)
);
create table bar_private.sales_import_lines (
 batch_id uuid not null references bar_private.sales_import_batches on delete cascade,
 line_no integer not null check (line_no > 0),
 external_line_id text,
 document_ref text,
 sold_at timestamptz not null,
 external_product_code text not null check (length(btrim(external_product_code)) > 0),
 product_name_raw text,
 quantity numeric(18,6) not null check (quantity <> 0),
 unit_gross numeric(14,4),
 line_gross numeric(14,2) not null,
 discount_gross numeric(14,2) not null default 0,
 vat_rate numeric(5,2) check (vat_rate between 0 and 100),
 sale_kind text not null default 'commercial' check (sale_kind in ('commercial','protocol','staff','void')),
 raw jsonb not null default '{}'::jsonb,
 product_id uuid references bar_private.products,
 dedupe_key text,
 primary key (batch_id, line_no)
);
create function bar_private.guard_sales_line() returns trigger
language plpgsql security invoker set search_path = pg_catalog as $$
declare st text;
begin
 select status into st from bar_private.sales_import_batches where id = case when tg_op='DELETE' then old.batch_id else new.batch_id end;
 if st in ('posted','rejected') and not (tg_op='DELETE' and st='rejected') then raise exception 'Lotul de vânzări este %', st; end if;
 if tg_op='DELETE' then return old; end if; return new;
end $$;
create trigger guard_sales_line before insert or update or delete on bar_private.sales_import_lines
for each row execute function bar_private.guard_sales_line();

-- Canonical ledger: one row per real sale line, whatever the POS.
create table bar_private.sales_lines (
 id bigint generated always as identity primary key,
 source_system text not null,
 dedupe_key text not null,
 batch_id uuid not null,
 line_no integer not null,
 sold_at timestamptz not null,
 business_date date not null,
 document_ref text,
 product_id uuid not null references bar_private.products,
 recipe_id uuid references bar_private.recipe_versions,
 quantity numeric(18,6) not null,
 line_gross numeric(14,2) not null,
 discount_gross numeric(14,2) not null,
 vat_rate numeric(5,2) not null,
 line_net numeric(16,4) not null,
 line_vat numeric(16,4) not null,
 sale_kind text not null,
 consumption_cost numeric(16,4) not null default 0,
 posted_at timestamptz not null default now(),
 unique (source_system, dedupe_key),
 foreign key (batch_id, line_no) references bar_private.sales_import_lines
);
create index sales_lines_date_idx on bar_private.sales_lines(business_date);
create trigger sales_lines_append_only before update or delete on bar_private.sales_lines
for each row execute function bar_private.forbid_change();

-- Deterministic dedupe key: stable external id when the source has one, otherwise a hash of the business
-- identity of the line plus the occurrence index of identical lines on the same document.
create function bar_private.compute_sales_dedupe_keys(p_batch uuid) returns void
language sql security invoker set search_path = pg_catalog as $$
 update bar_private.sales_import_lines l set dedupe_key = k.key
 from (
  select batch_id, line_no,
   case when external_line_id is not null and length(btrim(external_line_id)) > 0 then 'id:'||btrim(external_line_id)
   else 'h:'||md5(concat_ws('|', coalesce(document_ref,''), to_char(sold_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS'),
          external_product_code, quantity::text, line_gross::text, discount_gross::text,
          row_number() over (partition by coalesce(document_ref,''), sold_at, external_product_code, quantity, line_gross, discount_gross order by line_no)))
   end key
  from bar_private.sales_import_lines where batch_id = p_batch
 ) k
 where l.batch_id = k.batch_id and l.line_no = k.line_no;
$$;

create function bar_private.validate_sales_batch(p_batch uuid, p_actor uuid) returns jsonb
language plpgsql security invoker set search_path = pg_catalog as $$
declare b bar_private.sales_import_batches; tol numeric := bar_private.setting_text('amount_tolerance_ron')::numeric;
        r record; n int; s numeric; blocking int;
begin
 perform bar_private.require_member(p_actor, array['finance','operations']);
 select * into b from bar_private.sales_import_batches where id=p_batch for update;
 if b.id is null then raise exception 'Lot inexistent'; end if;
 if b.status not in ('staged','validated') then raise exception 'Lotul este %', b.status; end if;
 delete from bar_private.import_issues where batch_kind='sales' and batch_id=p_batch;

 update bar_private.sales_import_lines l set product_id = a.product_id
   from bar_private.pos_aliases a
  where l.batch_id=p_batch and a.source_system=b.source_system and a.external_code=l.external_product_code;
 update bar_private.sales_import_lines l set product_id = null
  where l.batch_id=p_batch and not exists (select 1 from bar_private.pos_aliases a where a.source_system=b.source_system and a.external_code=l.external_product_code);
 perform bar_private.compute_sales_dedupe_keys(p_batch);

 select count(*), coalesce(sum(line_gross),0) into n, s from bar_private.sales_import_lines where batch_id=p_batch and sale_kind<>'void';
 if n = 0 then perform bar_private.issue('sales',p_batch,null,'blocking','empty','Raportul nu conține vânzări'); end if;
 if b.declared_line_count is not null and b.declared_line_count <> (select count(*) from bar_private.sales_import_lines where batch_id=p_batch) then
   perform bar_private.issue('sales',p_batch,null,'blocking','line_count','Numărul de linii citite diferă de cel declarat în raport');
 end if;
 if b.declared_gross_total is not null and abs(s - b.declared_gross_total) > tol then
   perform bar_private.issue('sales',p_batch,null,'blocking','gross_total',format('Total linii %s ≠ total raport %s', s, b.declared_gross_total));
 end if;

 for r in select external_product_code, min(product_name_raw) nm, string_agg(line_no::text, ',' order by line_no) rows
            from bar_private.sales_import_lines where batch_id=p_batch and product_id is null and sale_kind<>'void' group by external_product_code loop
   perform bar_private.issue('sales',p_batch,r.rows,'blocking','unmapped',format('Cod POS necunoscut %s (%s): importați nomenclatorul sau asociați produsul', r.external_product_code, coalesce(r.nm,'?')));
 end loop;
 for r in select dedupe_key, string_agg(line_no::text, ',') rows from bar_private.sales_import_lines
            where batch_id=p_batch group by dedupe_key having count(*) > 1 loop
   perform bar_private.issue('sales',p_batch,r.rows,'blocking','duplicate_in_file','Linie dublată în fișier');
 end loop;
 for r in select line_no, sold_at, bar_private.business_date(sold_at) bd from bar_private.sales_import_lines
            where batch_id=p_batch and bar_private.business_date(sold_at) not between b.period_from and b.period_to loop
   perform bar_private.issue('sales',p_batch,r.line_no::text,'blocking','out_of_period',format('Vânzare din %s, în afara perioadei raportului', r.bd));
 end loop;
 for r in select l.line_no, p.name from bar_private.sales_import_lines l join bar_private.products p on p.id=l.product_id
           where l.batch_id=p_batch and l.vat_rate is null
             and not exists (select 1 from bar_private.product_prices pr where pr.product_id=l.product_id and pr.price_kind='standard'
                             and pr.vat_rate is not null and pr.valid_from<=l.sold_at and (pr.valid_until is null or pr.valid_until>l.sold_at)) loop
   perform bar_private.issue('sales',p_batch,r.line_no::text,'blocking','no_vat','Cotă TVA necunoscută: '||r.name);
 end loop;
 for r in select p.name, string_agg(l.line_no::text, ',' order by l.line_no) rows
            from bar_private.sales_import_lines l join bar_private.products p on p.id=l.product_id
           where l.batch_id=p_batch and l.sale_kind<>'void' and p.consumes_stock and bar_private.recipe_at(l.product_id,l.sold_at) is null
           group by p.name loop
   perform bar_private.issue('sales',p_batch,r.rows,'blocking','no_recipe','Fără rețetă publicată la data vânzării: '||r.name);
 end loop;
 for r in select line_no from bar_private.sales_import_lines
           where batch_id=p_batch and unit_gross is not null and abs(unit_gross*quantity - discount_gross - line_gross) > tol loop
   perform bar_private.issue('sales',p_batch,r.line_no::text,'warning','line_math','Preț × cantitate − reducere ≠ valoare linie');
 end loop;
 for r in select l.line_no, p.name, l.unit_gross, pr.gross_ron from bar_private.sales_import_lines l
            join bar_private.products p on p.id=l.product_id
            join bar_private.product_prices pr on pr.product_id=l.product_id and pr.price_kind='standard'
                 and pr.valid_from<=l.sold_at and (pr.valid_until is null or pr.valid_until>l.sold_at)
           where l.batch_id=p_batch and l.sale_kind='commercial' and l.unit_gross is not null and l.unit_gross <> pr.gross_ron loop
   perform bar_private.issue('sales',p_batch,r.line_no::text,'warning','price_differs',format('%s vândut cu %s lei, catalog %s lei', r.name, r.unit_gross, r.gross_ron));
 end loop;
 if exists (select 1 from bar_private.sales_import_lines where batch_id=p_batch and document_ref is null and external_line_id is null) then
   perform bar_private.issue('sales',p_batch,null,'warning','weak_dedupe','Linii fără număr de bon și fără ID: deduplicarea se bazează doar pe moment, produs și valoare');
 end if;
 select count(*) into n from bar_private.sales_import_lines l
  where l.batch_id=p_batch and exists (select 1 from bar_private.sales_lines s where s.source_system=b.source_system and s.dedupe_key=l.dedupe_key);
 if n > 0 then
   perform bar_private.issue('sales',p_batch,null,'info','already_posted',format('%s linii sunt deja înregistrate din importuri anterioare și vor fi sărite', n));
 end if;

 select count(*) into blocking from bar_private.import_issues where batch_kind='sales' and batch_id=p_batch and severity='blocking';
 update bar_private.sales_import_batches set status = case when blocking=0 then 'validated' else 'staged' end where id=p_batch;
 perform bar_private.audit(p_actor,'sales.validate','sales_import',p_batch::text,jsonb_build_object('blocking',blocking));
 return bar_private.issue_summary('sales',p_batch);
end $$;

create function bar_private.post_sales_batch(p_batch uuid, p_actor uuid) returns jsonb
language plpgsql security invoker set search_path = pg_catalog as $$
declare b bar_private.sales_import_batches; summary jsonb; l record; rl record; rid uuid;
        vat numeric; net numeric; cost numeric; m bar_private.stock_movements;
        inserted int := 0; skipped int := 0; gross numeric := 0; total_cost numeric := 0; v_result jsonb;
begin
 perform bar_private.require_member(p_actor, array['finance','operations']);
 -- one posting at a time keeps deduplication and WAC deterministic
 perform pg_advisory_xact_lock(hashtext('bar_private.post_sales'));
 summary := bar_private.validate_sales_batch(p_batch, p_actor);
 select * into b from bar_private.sales_import_batches where id=p_batch for update;
 if b.status <> 'validated' then raise exception 'Lotul are erori blocante: %', summary->'issues'; end if;

 for l in select * from bar_private.sales_import_lines where batch_id=p_batch and sale_kind<>'void' order by sold_at, line_no loop
   if exists (select 1 from bar_private.sales_lines where source_system=b.source_system and dedupe_key=l.dedupe_key) then
     skipped := skipped + 1; continue;
   end if;
   vat := coalesce(l.vat_rate, (select pr.vat_rate from bar_private.product_prices pr where pr.product_id=l.product_id and pr.price_kind='standard'
                  and pr.valid_from<=l.sold_at and (pr.valid_until is null or pr.valid_until>l.sold_at)));
   net := round(l.line_gross / (1 + vat/100), 4);
   rid := case when (select consumes_stock from bar_private.products where id=l.product_id) then bar_private.recipe_at(l.product_id, l.sold_at) end;
   cost := 0;
   if rid is not null then
     for rl in select stock_item_id, quantity_base from bar_private.recipe_lines where recipe_id=rid order by stock_item_id loop
       m := bar_private.apply_movement(rl.stock_item_id,'sale',-(rl.quantity_base*l.quantity),null,l.sold_at,
                                       'sales_import_line',l.batch_id::text||':'||l.line_no,p_actor);
       cost := cost - m.value_net;
     end loop;
   end if;
   insert into bar_private.sales_lines(source_system,dedupe_key,batch_id,line_no,sold_at,business_date,document_ref,product_id,recipe_id,
          quantity,line_gross,discount_gross,vat_rate,line_net,line_vat,sale_kind,consumption_cost)
   values (b.source_system,l.dedupe_key,l.batch_id,l.line_no,l.sold_at,bar_private.business_date(l.sold_at),l.document_ref,l.product_id,rid,
          l.quantity,l.line_gross,l.discount_gross,vat,net,l.line_gross-net,l.sale_kind,cost);
   inserted := inserted + 1; gross := gross + l.line_gross; total_cost := total_cost + cost;
 end loop;

 v_result := jsonb_build_object('posted_lines',inserted,'skipped_duplicates',skipped,'gross',gross,'consumption_cost',round(total_cost,2),
   'voids',(select count(*) from bar_private.sales_import_lines where batch_id=p_batch and sale_kind='void'));
 update bar_private.sales_import_batches set status='posted', posted_by=p_actor, posted_at=now(), result=v_result where id=p_batch;
 perform bar_private.audit(p_actor,'sales.post','sales_import',p_batch::text,v_result);
 return v_result;
end $$;

create function bar_private.reject_sales_batch(p_batch uuid, p_reason text, p_actor uuid) returns void
language plpgsql security invoker set search_path = pg_catalog as $$
begin
 perform bar_private.require_member(p_actor, array['finance','operations']);
 update bar_private.sales_import_batches set status='rejected', result=jsonb_build_object('reason',p_reason)
  where id=p_batch and status in ('staged','validated');
 if not found then raise exception 'Doar un lot neînregistrat poate fi respins'; end if;
 perform bar_private.audit(p_actor,'sales.reject','sales_import',p_batch::text,jsonb_build_object('reason',p_reason));
end $$;

-- Which business days are covered by posted imports (gaps = days to import).
create view bar_private.sales_coverage as
 select d::date business_date,
        exists (select 1 from bar_private.sales_import_batches b where b.status='posted' and d::date between b.period_from and b.period_to) covered,
        (select count(*) from bar_private.sales_lines s where s.business_date=d::date) lines
   from generate_series((select min(period_from) from bar_private.sales_import_batches where status='posted'),
                        (select max(period_to) from bar_private.sales_import_batches where status='posted'), interval '1 day') d;

do $$ declare t record; begin
 for t in select tablename from pg_tables where schemaname='bar_private' loop
   execute format('alter table bar_private.%I enable row level security', t.tablename);
 end loop;
end $$;
revoke all on all tables in schema bar_private from public, anon, authenticated, service_role;
revoke all on all sequences in schema bar_private from public, anon, authenticated, service_role;
revoke all on all functions in schema bar_private from public, anon, authenticated, service_role;
comment on table bar_private.sales_lines is 'Canonical, vendor-independent sales ledger. Unique per (source_system, dedupe_key). Append-only.';
comment on table bar_private.sales_import_lines is 'Adapter output (file parser, POS API, manual). Only adapters know vendor formats.';
