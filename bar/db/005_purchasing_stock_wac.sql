-- 005 · Supplier invoices (photo / PDF / XML), goods receipts, append-only stock ledger and weighted average cost.
-- AI may only fill extraction fields; nothing reaches stock or costs without human validation.

create table bar_private.cost_categories (
 id uuid primary key default gen_random_uuid(),
 code text not null unique check (code ~ '^[a-z0-9_]+$'),
 name text not null check (length(btrim(name)) > 0),
 behavior text not null check (behavior in ('fixed','variable','semi')),
 active boolean not null default true
);
insert into bar_private.cost_categories(code,name,behavior) values
 ('rent','Chirie / cotă spațiu','fixed'),
 ('salaries','Salarii și contribuții','fixed'),
 ('utilities','Utilități','semi'),
 ('accounting','Contabilitate','fixed'),
 ('software','Licențe și abonamente','fixed'),
 ('marketing','Marketing','fixed'),
 ('maintenance','Întreținere și reparații','semi'),
 ('consumables','Consumabile (pahare, paie, șervețele)','variable'),
 ('card_fees','Comisioane card','variable'),
 ('other','Altele','semi');

create table bar_private.suppliers (
 id uuid primary key default gen_random_uuid(),
 name text not null check (length(btrim(name)) > 0),
 tax_id text unique check (tax_id is null or tax_id ~ '^(RO)?[0-9]{2,10}$'),
 active boolean not null default true,
 created_at timestamptz not null default now()
);

alter table bar_private.stock_items
 add column par_level numeric(18,6) check (par_level >= 0),
 add column lead_time_days integer not null default 2 check (lead_time_days between 0 and 60),
 add column preferred_supplier_id uuid references bar_private.suppliers,
 add column preferred_package_id uuid references bar_private.stock_packages;

create table bar_private.supplier_invoices (
 id uuid primary key default gen_random_uuid(),
 supplier_id uuid references bar_private.suppliers,
 invoice_number text,
 issue_date date,
 due_date date,
 source_format text not null check (source_format in ('photo','pdf','xml')),
 document_path text not null check (length(btrim(document_path)) > 0),
 document_sha256 text not null unique check (document_sha256 ~ '^[0-9a-f]{64}$'),
 extraction_method text not null check (extraction_method in ('efactura_xml','ai','manual')),
 extraction_confidence numeric(4,3) check (extraction_confidence between 0 and 1),
 extraction_payload jsonb not null default '{}'::jsonb,
 total_net numeric(14,2),
 total_vat numeric(14,2),
 total_gross numeric(14,2),
 status text not null default 'draft' check (status in ('draft','validated','received','cancelled')),
 uploaded_by uuid not null references bar_private.members,
 uploaded_at timestamptz not null default now(),
 validated_by uuid references bar_private.members,
 validated_at timestamptz,
 unique (supplier_id, invoice_number),
 check (source_format <> 'xml' or extraction_method in ('efactura_xml','manual')),
 check (status in ('draft','cancelled') or (supplier_id is not null and invoice_number is not null and issue_date is not null
        and total_net is not null and total_gross is not null and validated_by is not null))
);
create table bar_private.supplier_invoice_lines (
 id uuid primary key default gen_random_uuid(),
 invoice_id uuid not null references bar_private.supplier_invoices on delete cascade,
 line_no integer not null check (line_no > 0),
 description text not null check (length(btrim(description)) > 0),
 supplier_code text,
 quantity numeric(18,6) not null,
 unit_raw text,
 unit_price_net numeric(18,6),
 line_net numeric(14,2) not null,
 vat_rate numeric(5,2) check (vat_rate between 0 and 100),
 line_vat numeric(14,2),
 line_kind text not null default 'stock' check (line_kind in ('stock','expense','discount','deposit')),
 stock_item_id uuid references bar_private.stock_items,
 package_id uuid references bar_private.stock_packages,
 quantity_base numeric(18,6) check (quantity_base > 0),
 cost_category_id uuid references bar_private.cost_categories,
 unique (invoice_id, line_no)
);
create function bar_private.fill_invoice_line_base() returns trigger
language plpgsql security invoker set search_path = pg_catalog as $$
declare pk bar_private.stock_packages; st text;
begin
 select status into st from bar_private.supplier_invoices where id=new.invoice_id;
 if st <> 'draft' then raise exception 'Liniile se modifică doar cât factura este ciornă'; end if;
 if new.package_id is not null then
   select * into pk from bar_private.stock_packages where id=new.package_id;
   if pk.stock_item_id is distinct from new.stock_item_id then raise exception 'Ambalajul nu aparține articolului de stoc'; end if;
   if new.quantity_base is null and new.quantity > 0 then new.quantity_base := new.quantity * pk.quantity_in_base_units; end if;
 end if;
 return new;
end $$;
create trigger fill_invoice_line_base before insert or update on bar_private.supplier_invoice_lines
for each row execute function bar_private.fill_invoice_line_base();

create table bar_private.supplier_item_aliases (
 supplier_id uuid not null references bar_private.suppliers,
 match_key text not null check (length(match_key) > 0),
 stock_item_id uuid not null references bar_private.stock_items,
 package_id uuid references bar_private.stock_packages,
 primary key (supplier_id, match_key)
);

create table bar_private.cost_entries (
 id uuid primary key default gen_random_uuid(),
 category_id uuid not null references bar_private.cost_categories,
 period_month date not null check (period_month = date_trunc('month', period_month)::date),
 amount_net numeric(14,2) not null,
 vat_amount numeric(14,2) not null default 0,
 vat_deductible boolean not null default true,
 description text not null check (length(btrim(description)) > 0),
 source text not null check (source in ('manual','invoice')),
 invoice_line_id uuid unique references bar_private.supplier_invoice_lines,
 created_by uuid not null references bar_private.members,
 created_at timestamptz not null default now(),
 check ((source = 'invoice') = (invoice_line_id is not null))
);

-- Stock ledger ------------------------------------------------------------------------------------
create table bar_private.stock_balances (
 stock_item_id uuid primary key references bar_private.stock_items,
 quantity_base numeric(18,6) not null default 0,
 avg_unit_cost numeric(18,8) not null default 0 check (avg_unit_cost >= 0),
 updated_at timestamptz not null default now()
);
create table bar_private.stock_movements (
 id bigint generated always as identity primary key,
 stock_item_id uuid not null references bar_private.stock_items,
 movement_type text not null check (movement_type in ('opening','receipt','sale','waste','inventory')),
 occurred_at timestamptz not null,
 quantity_base numeric(18,6) not null check (quantity_base <> 0),
 unit_cost numeric(18,8) not null check (unit_cost >= 0),
 value_net numeric(16,4) not null,
 balance_after numeric(18,6) not null,
 avg_cost_after numeric(18,8) not null,
 ref_type text not null,
 ref_id text not null,
 actor uuid references bar_private.members,
 created_at timestamptz not null default clock_timestamp()
);
create index stock_movements_item_time_idx on bar_private.stock_movements(stock_item_id, occurred_at);
create index stock_movements_ref_idx on bar_private.stock_movements(ref_type, ref_id);

create function bar_private.forbid_change() returns trigger
language plpgsql security invoker set search_path = pg_catalog as $$
begin raise exception '% este append-only', tg_table_name; end $$;
create trigger stock_movements_append_only before update or delete on bar_private.stock_movements
for each row execute function bar_private.forbid_change();

-- Single entry point for every stock change. WAC in posting order:
--  inflow with cost (receipt/opening): avg = (q*avg + dq*c)/(q+dq); if q <= 0, avg = c.
--  any other movement is valued at the current avg and leaves avg unchanged. Negative stock is allowed and reported.
create function bar_private.apply_movement(p_item uuid, p_type text, p_qty numeric, p_unit_cost numeric,
  p_at timestamptz, p_ref_type text, p_ref_id text, p_actor uuid) returns bar_private.stock_movements
language plpgsql security invoker set search_path = pg_catalog as $$
declare b bar_private.stock_balances; cost numeric; new_q numeric; new_avg numeric; m bar_private.stock_movements;
begin
 if p_qty = 0 then raise exception 'Cantitate zero'; end if;
 insert into bar_private.stock_balances(stock_item_id) values (p_item) on conflict do nothing;
 select * into b from bar_private.stock_balances where stock_item_id=p_item for update;
 new_q := b.quantity_base + p_qty;
 if p_type in ('receipt','opening') then
   if p_qty < 0 or p_unit_cost is null or p_unit_cost < 0 then raise exception 'Intrarea necesită cantitate și cost pozitive'; end if;
   cost := p_unit_cost;
   new_avg := case when b.quantity_base <= 0 then cost
                   else round((b.quantity_base*b.avg_unit_cost + p_qty*cost)/new_q, 8) end;
 else
   cost := b.avg_unit_cost; new_avg := b.avg_unit_cost;
 end if;
 update bar_private.stock_balances set quantity_base=new_q, avg_unit_cost=new_avg, updated_at=now() where stock_item_id=p_item;
 insert into bar_private.stock_movements(stock_item_id,movement_type,occurred_at,quantity_base,unit_cost,value_net,balance_after,avg_cost_after,ref_type,ref_id,actor)
 values (p_item,p_type,p_at,p_qty,cost,round(p_qty*cost,4),new_q,new_avg,p_ref_type,p_ref_id,p_actor)
 returning * into m;
 return m;
end $$;

create function bar_private.post_opening_stock(p_item uuid, p_qty numeric, p_unit_cost numeric, p_at timestamptz, p_actor uuid) returns bigint
language plpgsql security invoker set search_path = pg_catalog as $$
declare m bar_private.stock_movements;
begin
 perform bar_private.require_member(p_actor, array['finance']);
 perform 1 from bar_private.stock_items where id=p_item for update;
 if exists (select 1 from bar_private.stock_movements where stock_item_id=p_item) then
   raise exception 'Stocul inițial se poate introduce doar înainte de orice mișcare';
 end if;
 m := bar_private.apply_movement(p_item,'opening',p_qty,p_unit_cost,p_at,'opening',p_item::text,p_actor);
 perform bar_private.audit(p_actor,'stock.opening','stock_item',p_item::text,jsonb_build_object('qty',p_qty,'unit_cost',p_unit_cost));
 return m.id;
end $$;

-- Invoices ----------------------------------------------------------------------------------------
create function bar_private.validate_invoice(p_invoice uuid, p_actor uuid) returns jsonb
language plpgsql security invoker set search_path = pg_catalog as $$
declare i bar_private.supplier_invoices; tol numeric := bar_private.setting_text('amount_tolerance_ron')::numeric;
        s_net numeric; s_vat numeric; l record; blocking int;
begin
 perform bar_private.require_member(p_actor, array['finance']);
 select * into i from bar_private.supplier_invoices where id=p_invoice for update;
 if i.id is null then raise exception 'Factură inexistentă'; end if;
 if i.status <> 'draft' then raise exception 'Factura este %', i.status; end if;
 delete from bar_private.import_issues where batch_kind='invoice' and batch_id=p_invoice;

 if i.supplier_id is null then perform bar_private.issue('invoice',p_invoice,null,'blocking','no_supplier','Furnizor neidentificat'); end if;
 if i.invoice_number is null then perform bar_private.issue('invoice',p_invoice,null,'blocking','no_number','Număr factură lipsă'); end if;
 if i.issue_date is null then perform bar_private.issue('invoice',p_invoice,null,'blocking','no_date','Data facturii lipsă'); end if;
 if i.total_net is null or i.total_gross is null then perform bar_private.issue('invoice',p_invoice,null,'blocking','no_totals','Totalurile facturii lipsesc'); end if;
 if i.extraction_method='ai' and coalesce(i.extraction_confidence,0) < 0.9 then
   perform bar_private.issue('invoice',p_invoice,null,'warning','ai_low_confidence','Extragere AI cu încredere redusă: verificați fiecare linie cu documentul');
 end if;
 if exists (select 1 from bar_private.supplier_invoices x where x.id<>i.id and x.status<>'cancelled'
            and x.supplier_id=i.supplier_id and x.issue_date=i.issue_date and x.total_gross=i.total_gross) then
   perform bar_private.issue('invoice',p_invoice,null,'warning','possible_duplicate','Există altă factură de la același furnizor, aceeași dată și același total');
 end if;
 if not exists (select 1 from bar_private.supplier_invoice_lines where invoice_id=p_invoice) then
   perform bar_private.issue('invoice',p_invoice,null,'blocking','no_lines','Factura nu are linii');
 end if;

 select coalesce(sum(line_net),0), coalesce(sum(coalesce(line_vat, round(line_net*coalesce(vat_rate,0)/100,2))),0)
   into s_net, s_vat from bar_private.supplier_invoice_lines where invoice_id=p_invoice;
 if i.total_net is not null and abs(s_net - i.total_net) > tol then
   perform bar_private.issue('invoice',p_invoice,null,'blocking','net_mismatch',format('Suma liniilor (%s) diferă de totalul fără TVA (%s)', s_net, i.total_net));
 end if;
 if i.total_vat is not null and abs(s_vat - i.total_vat) > tol then
   perform bar_private.issue('invoice',p_invoice,null,'blocking','vat_mismatch',format('TVA pe linii (%s) diferă de TVA total (%s)', s_vat, i.total_vat));
 end if;
 if i.total_gross is not null and i.total_net is not null and i.total_vat is not null and abs(i.total_net + i.total_vat - i.total_gross) > tol then
   perform bar_private.issue('invoice',p_invoice,null,'blocking','gross_mismatch','Net + TVA ≠ total de plată');
 end if;

 for l in select * from bar_private.supplier_invoice_lines where invoice_id=p_invoice order by line_no loop
   if l.vat_rate is null and l.line_vat is null then
     perform bar_private.issue('invoice',p_invoice,l.line_no::text,'blocking','no_vat','Cotă TVA lipsă: '||l.description);
   end if;
   if l.line_kind='stock' then
     if l.stock_item_id is null or l.quantity_base is null then
       perform bar_private.issue('invoice',p_invoice,l.line_no::text,'blocking','unmapped','Linie de marfă nelegată de un articol de stoc: '||l.description);
     elsif l.quantity <= 0 or l.line_net < 0 then
       perform bar_private.issue('invoice',p_invoice,l.line_no::text,'blocking','stock_return','Retur/stornare marfă: se tratează separat, nu prin recepție');
     end if;
   elsif l.line_kind='expense' and l.cost_category_id is null then
     perform bar_private.issue('invoice',p_invoice,l.line_no::text,'blocking','no_cost_category','Cheltuială fără categorie: '||l.description);
   elsif l.line_kind='discount' and l.line_net > 0 then
     perform bar_private.issue('invoice',p_invoice,l.line_no::text,'blocking','discount_sign','Reducerea trebuie să fie negativă');
   end if;
 end loop;

 select count(*) into blocking from bar_private.import_issues where batch_kind='invoice' and batch_id=p_invoice and severity='blocking';
 if blocking = 0 then
   update bar_private.supplier_invoices set status='validated', validated_by=p_actor, validated_at=now() where id=p_invoice;
   -- remember supplier codes / descriptions for the next extraction
   insert into bar_private.supplier_item_aliases(supplier_id,match_key,stock_item_id,package_id)
   select i.supplier_id, lower(coalesce(nullif(btrim(supplier_code),''), btrim(description))), stock_item_id, package_id
     from bar_private.supplier_invoice_lines where invoice_id=p_invoice and line_kind='stock' and stock_item_id is not null
   on conflict (supplier_id,match_key) do update set stock_item_id=excluded.stock_item_id, package_id=excluded.package_id;
   insert into bar_private.cost_entries(category_id,period_month,amount_net,vat_amount,description,source,invoice_line_id,created_by)
   select cost_category_id, date_trunc('month',i.issue_date)::date, line_net,
          coalesce(line_vat, round(line_net*coalesce(vat_rate,0)/100,2)), description, 'invoice', id, p_actor
     from bar_private.supplier_invoice_lines where invoice_id=p_invoice and line_kind='expense';
 end if;
 perform bar_private.audit(p_actor,'invoice.validate','supplier_invoice',p_invoice::text,jsonb_build_object('blocking',blocking,'method',i.extraction_method));
 return bar_private.issue_summary('invoice',p_invoice);
end $$;

-- Goods receipts (NIR) ----------------------------------------------------------------------------
create table bar_private.goods_receipts (
 id uuid primary key default gen_random_uuid(),
 invoice_id uuid unique references bar_private.supplier_invoices,
 received_at timestamptz not null,
 status text not null default 'draft' check (status in ('draft','posted')),
 notes text,
 created_by uuid not null references bar_private.members,
 created_at timestamptz not null default now(),
 posted_by uuid references bar_private.members,
 posted_at timestamptz
);
create table bar_private.goods_receipt_lines (
 id uuid primary key default gen_random_uuid(),
 receipt_id uuid not null references bar_private.goods_receipts on delete cascade,
 stock_item_id uuid not null references bar_private.stock_items,
 invoice_line_id uuid references bar_private.supplier_invoice_lines,
 quantity_base numeric(18,6) not null check (quantity_base > 0),
 total_cost_net numeric(16,4) not null check (total_cost_net >= 0),
 unique (receipt_id, invoice_line_id)
);
create function bar_private.guard_receipt_line() returns trigger
language plpgsql security invoker set search_path = pg_catalog as $$
declare st text;
begin
 select status into st from bar_private.goods_receipts where id = case when tg_op='DELETE' then old.receipt_id else new.receipt_id end for update;
 if st = 'posted' then raise exception 'Recepția este înregistrată și nu mai poate fi modificată'; end if;
 if tg_op='DELETE' then return old; end if; return new;
end $$;
create trigger guard_receipt_line before insert or update or delete on bar_private.goods_receipt_lines
for each row execute function bar_private.guard_receipt_line();

-- Discounts are spread over stock lines proportionally to net value; deposits (SGR) never enter goods cost.
create function bar_private.create_receipt_from_invoice(p_invoice uuid, p_received_at timestamptz, p_actor uuid) returns uuid
language plpgsql security invoker set search_path = pg_catalog as $$
declare i bar_private.supplier_invoices; rid uuid; stock_net numeric; disc numeric;
begin
 perform bar_private.require_member(p_actor, array['finance','operations']);
 select * into i from bar_private.supplier_invoices where id=p_invoice for update;
 if i.status <> 'validated' then raise exception 'Recepția se face doar pe o factură validată'; end if;
 select coalesce(sum(line_net),0) into stock_net from bar_private.supplier_invoice_lines where invoice_id=p_invoice and line_kind='stock';
 select coalesce(sum(line_net),0) into disc from bar_private.supplier_invoice_lines where invoice_id=p_invoice and line_kind='discount';
 if stock_net + disc < 0 then raise exception 'Reducerile depășesc valoarea mărfii'; end if;
 insert into bar_private.goods_receipts(invoice_id,received_at,created_by) values (p_invoice,p_received_at,p_actor) returning id into rid;
 insert into bar_private.goods_receipt_lines(receipt_id,stock_item_id,invoice_line_id,quantity_base,total_cost_net)
 select rid, stock_item_id, id, quantity_base,
        round(line_net + case when stock_net > 0 then disc * line_net / stock_net else 0 end, 4)
   from bar_private.supplier_invoice_lines where invoice_id=p_invoice and line_kind='stock' order by line_no;
 perform bar_private.audit(p_actor,'receipt.create','goods_receipt',rid::text,jsonb_build_object('invoice',p_invoice));
 return rid;
end $$;

create function bar_private.post_receipt(p_receipt uuid, p_actor uuid) returns jsonb
language plpgsql security invoker set search_path = pg_catalog as $$
declare r bar_private.goods_receipts; l record; n int := 0; total numeric := 0;
begin
 perform bar_private.require_member(p_actor, array['finance']);
 select * into r from bar_private.goods_receipts where id=p_receipt for update;
 if r.id is null then raise exception 'Recepție inexistentă'; end if;
 if r.status <> 'draft' then raise exception 'Recepția este deja înregistrată'; end if;
 if not exists (select 1 from bar_private.goods_receipt_lines where receipt_id=p_receipt) then raise exception 'Recepție fără linii'; end if;
 for l in select * from bar_private.goods_receipt_lines where receipt_id=p_receipt order by id loop
   perform bar_private.apply_movement(l.stock_item_id,'receipt',l.quantity_base,l.total_cost_net/l.quantity_base,
                                      r.received_at,'goods_receipt',p_receipt::text,p_actor);
   n := n + 1; total := total + l.total_cost_net;
 end loop;
 update bar_private.goods_receipts set status='posted', posted_by=p_actor, posted_at=now() where id=p_receipt;
 if r.invoice_id is not null then update bar_private.supplier_invoices set status='received' where id=r.invoice_id; end if;
 perform bar_private.audit(p_actor,'receipt.post','goods_receipt',p_receipt::text,jsonb_build_object('lines',n,'value_net',total));
 return jsonb_build_object('lines',n,'value_net',round(total,2));
end $$;

do $$ declare t record; begin
 for t in select tablename from pg_tables where schemaname='bar_private' loop
   execute format('alter table bar_private.%I enable row level security', t.tablename);
 end loop;
end $$;
revoke all on all tables in schema bar_private from public, anon, authenticated, service_role;
revoke all on all sequences in schema bar_private from public, anon, authenticated, service_role;
revoke all on all functions in schema bar_private from public, anon, authenticated, service_role;
comment on table bar_private.stock_movements is 'Append-only ledger; every stock change goes through apply_movement(). WAC computed in posting order.';
comment on table bar_private.supplier_invoices is 'AI/XML extraction fills draft fields only; validated_by is always a person.';
