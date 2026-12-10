-- Bar application boundary. The private schema stays outside the Data API.
begin;

alter table bar_private.members add column google_invited boolean not null default false;
create table bar_private.document_payloads (
 document_id uuid primary key references bar_private.source_documents,
 payload bytea not null check(octet_length(payload) between 1 and 3145728)
);
alter table bar_private.document_payloads enable row level security;
revoke all on bar_private.document_payloads from public,anon,authenticated,service_role;

create table bar_private.cash_reserves (
 month_start date primary key references bar_private.finance_months,
 measured_day date not null,
 available_ron numeric(14,2) not null check(available_ron>=0),
 target_ron numeric(14,2) not null check(target_ron>=0),
 source_note text not null check(length(btrim(source_note))>0),
 recorded_by uuid not null references bar_private.members
);
alter table bar_private.cash_reserves enable row level security;
revoke all on bar_private.cash_reserves from public,anon,authenticated,service_role;

create function bar_private.application_member(p_roles text[], p_enroll boolean default false)
returns bar_private.members language plpgsql security invoker set search_path=pg_catalog as $$
declare m bar_private.members; g record;
begin
 if auth.uid() is null or auth.jwt()->>'is_anonymous'='true' then
   raise exception 'Autentificare necesară' using errcode='42501';
 end if;
 select i.provider_id,lower(i.identity_data->>'email') as email into g
 from auth.identities i
 where i.user_id=auth.uid() and i.provider='google'
   and i.identity_data->>'email_verified'='true';
 if not found then raise exception 'Identitate Google verificată necesară' using errcode='42501'; end if;

 if p_enroll then
   update bar_private.members
   set google_subject=g.provider_id,active=true,google_invited=false
   where email=g.email and google_invited and google_subject is null and not active;
 end if;

 select * into m from bar_private.members
 where google_subject=g.provider_id and email=g.email and active and role=any(p_roles)
 for share;
 if not found then raise exception 'Acces Bar neacordat pentru acest cont sau rol' using errcode='42501'; end if;
 return m;
end $$;

create function bar_private.archive_upload(p_media text,p_payload text,p_member uuid)
returns uuid language plpgsql security invoker set search_path=pg_catalog as $$
declare bytes bytea; digest text; doc uuid;
begin
 if p_media not in ('application/pdf','text/csv') or p_payload is null or length(p_payload)>4194304 then
   raise exception 'Document nesuportat sau prea mare';
 end if;
 bytes:=decode(p_payload,'base64');
 if octet_length(bytes) not between 1 and 3145728 then raise exception 'Dimensiune document nevalidă'; end if;
 if p_media='application/pdf' and substring(bytes from 1 for 5)<>convert_to('%PDF-','UTF8') then
   raise exception 'Documentul trebuie să fie PDF';
 end if;
 digest:=encode(sha256(bytes),'hex');
 perform pg_advisory_xact_lock(1963,702);
 select id into doc from bar_private.source_documents where sha256=digest and media_type=p_media;
 if found then
   if not exists(select 1 from bar_private.document_payloads where document_id=doc) then
     insert into bar_private.document_payloads values(doc,bytes);
   end if;
   return doc;
 end if;
 if (select coalesce(sum(octet_length(payload)),0) from bar_private.document_payloads)+octet_length(bytes)>104857600 then
   raise exception 'Arhiva Bar a atins limita de 100 MiB';
 end if;
 insert into bar_private.source_documents(sha256,private_object_ref,media_type,uploaded_by)
 values(digest,'bar-db:'||digest,p_media,p_member) returning id into doc;
 insert into bar_private.document_payloads values(doc,bytes);
 return doc;
end $$;

create function bar_private.application_read(p_view text,p_id uuid,p_date date,p_member bar_private.members)
returns jsonb language plpgsql security invoker set search_path=pg_catalog as $$
declare result jsonb;
begin
 case p_view
 when 'catalog' then
   return jsonb_build_object(
     'products',(select jsonb_agg(to_jsonb(p)||jsonb_build_object('category',c.name) order by p.name,p.id)
       from bar_private.products p join bar_private.categories c on c.id=p.category_id),
     'recipes',(select jsonb_agg(jsonb_build_object('id',r.id,'product_id',r.product_id,'name',p.name,
       'status',r.status,'version_no',r.version_no,'valid_from',r.valid_from,'valid_until',r.valid_until) order by p.name,r.version_no desc)
       from bar_private.recipe_versions r join bar_private.products p on p.id=r.product_id),
     'specifications',(select jsonb_agg(to_jsonb(s) order by source_page,source_name) from bar_private.recipe_spec_review s));
 when 'recipe' then
   return (select jsonb_build_object('id',r.id,'status',r.status,'name',p.name,'product_id',p.id,
     'lines',(select jsonb_agg(jsonb_build_object('stock_item_id',l.stock_item_id,'quantity_base',l.quantity_base,
        'name',i.name,'unit',i.base_unit) order by i.name) from bar_private.recipe_lines l
         join bar_private.stock_items i on i.id=l.stock_item_id where l.recipe_id=r.id))
      from bar_private.recipe_versions r join bar_private.products p on p.id=r.product_id where r.id=p_id);
 when 'spec' then
   return (select to_jsonb(s)||jsonb_build_object('lines',(select jsonb_agg(to_jsonb(c) order by line_no)
      from bar_private.recipe_spec_components c where c.specification_id=s.id))
      from bar_private.recipe_specifications s where s.id=p_id);
 when 'stock' then
   return (select jsonb_agg(to_jsonb(i)||jsonb_build_object(
      'quantity',case when v.stock_item_id is not null or o.stock_item_id is not null then coalesce(v.closing_quantity,o.quantity) end,
      'value_ron',case when p_member.role in ('admin','finance') then case when v.stock_item_id is not null then v.closing_value_ron else o.inventory_value_ron end end)
      order by i.name,i.id)
     from bar_private.stock_items i
     left join bar_private.stock_openings o on o.stock_item_id=i.id
     left join lateral (select * from bar_private.stock_daily_valuation d where d.stock_item_id=i.id
       and d.business_day<=(now() at time zone 'Europe/Bucharest')::date order by d.business_day desc limit 1) v on true);
 when 'counts' then
   return (select jsonb_agg(to_jsonb(q) order by counted_at desc)
     from (select id,counted_at,status,count_kind,effective_day from bar_private.stock_counts order by counted_at desc limit 100) q);
 when 'count' then
   return (select jsonb_agg(jsonb_build_object('name',i.name,'base_unit',i.base_unit,
     'counted_quantity',l.counted_quantity) order by i.name)
     from bar_private.stock_count_lines l join bar_private.stock_items i on i.id=l.stock_item_id where l.count_id=p_id);
 when 'receipt-list' then
   return (select jsonb_agg(to_jsonb(q) order by invoice_date desc)
     from (select i.id,i.invoice_number,i.invoice_date,s.legal_name from bar_private.purchase_invoices i
        join bar_private.suppliers s on s.id=i.supplier_id where i.status='validated' order by i.invoice_date desc limit 100) q);
 when 'receipt' then
   return (select coalesce(jsonb_agg(to_jsonb(q) order by q.line_no),'[]'::jsonb) from (
     select l.id,l.line_no,l.description,l.quantity_base,i.base_unit,
       l.quantity_base-coalesce((select sum(rl.quantity_base) from bar_private.receipt_lines rl join bar_private.receipts r
       on r.id=rl.receipt_id where rl.invoice_line_id=l.id and r.status='posted'),0) as pending
     from bar_private.purchase_invoice_lines l join bar_private.stock_items i on i.id=l.stock_item_id
     join bar_private.purchase_invoices h on h.id=l.invoice_id where l.invoice_id=p_id and l.line_kind='stock' and h.status='validated') q);
 else
   if p_member.role not in ('admin','finance') then raise exception 'Acces financiar necesar' using errcode='42501'; end if;
 end case;
 case p_view
 when 'invoice-ai' then return 'true'::jsonb;
 when 'finance' then
   return jsonb_build_object(
     'summary',(select to_jsonb(d) from bar_private.finance_monthly_dashboard d where month_start=p_date),
     'reserve',(select to_jsonb(r)-'recorded_by' from bar_private.cash_reserves r where month_start=p_date),
     'setup',(select to_jsonb(f)-'approved_by' from bar_private.finance_months f where month_start=p_date),
     'days',(select jsonb_agg(to_jsonb(d) order by business_day desc) from bar_private.finance_daily_result d where month_start=p_date),
     'categories',(select jsonb_agg(to_jsonb(c) order by name) from bar_private.expense_categories c where active),
     'budgets',(select jsonb_agg(to_jsonb(b) order by label) from bar_private.expense_budget_lines b where month_start=p_date),
     'expenses',(select jsonb_agg(to_jsonb(e) order by incurred_date desc) from bar_private.expense_entries e
       where incurred_date>=p_date and incurred_date<(p_date+interval '1 month')::date));
 when 'invoices' then
   return jsonb_build_object('invoices',(select jsonb_agg(to_jsonb(q) order by invoice_date desc) from (
      select i.id,i.invoice_number,i.invoice_date,i.status,i.gross_total,s.legal_name from bar_private.purchase_invoices i
      join bar_private.suppliers s on s.id=i.supplier_id order by i.invoice_date desc limit 100) q),
     'evidence',(select jsonb_agg(to_jsonb(q) order by invoice_date desc) from (
      select e.id,e.invoice_number,e.invoice_date,e.status,e.gross_total,s.legal_name from bar_private.purchase_cost_evidence e
      join bar_private.suppliers s on s.id=e.supplier_id order by e.invoice_date desc limit 100) q));
 when 'invoice' then
   return (select to_jsonb(i)||jsonb_build_object('legal_name',s.legal_name,'tax_id_normalized',s.tax_id_normalized,'lines',(select jsonb_agg(to_jsonb(l) order by line_no)
     from bar_private.purchase_invoice_lines l where l.invoice_id=i.id)) from bar_private.purchase_invoices i join bar_private.suppliers s on s.id=i.supplier_id where i.id=p_id);
 when 'evidence' then
   return (select jsonb_build_object('lines',jsonb_agg(to_jsonb(l) order by line_no))
     from bar_private.purchase_cost_evidence_lines l where evidence_id=p_id);
 when 'document' then
   return (select jsonb_build_object('body',encode(p.payload,'base64'),'type',d.media_type)
     from bar_private.document_payloads p join bar_private.source_documents d on d.id=p.document_id
     where p.document_id=p_id);
 when 'sales' then
   return (select jsonb_agg(to_jsonb(q) order by created_at desc) from
     (select id,provider,status,period_start,period_end,created_at from bar_private.sales_imports order by created_at desc limit 100) q);
 when 'sales-report' then
   return (select to_jsonb(h)||jsonb_build_object(
     'rows',(select jsonb_agg(to_jsonb(r) order by row_no) from bar_private.sales_import_rows r where r.import_id=h.id),
     'days',(select jsonb_agg(to_jsonb(d)||jsonb_build_object('posted',exists(
       select 1 from bar_private.sales_day_postings ps where ps.import_id=h.id and ps.business_day=d.business_day))
       order by d.business_day) from bar_private.sales_import_days d where d.import_id=h.id))
     from bar_private.sales_imports h where h.id=p_id);
 else raise exception 'Secțiune necunoscută' using errcode='22023';
 end case;
end $$;

create function public.bar_read(p_view text,p_id uuid default null,p_date date default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare m bar_private.members;
begin
 m:=bar_private.application_member(array['admin','operations','finance'],p_view='session');
 if p_view='session' then return jsonb_build_object('name',m.display_name,'role',m.role); end if;
 return bar_private.application_read(p_view,p_id,p_date,m);
end $$;
revoke all on function public.bar_read(text,uuid,date) from public,anon,authenticated,service_role;
grant execute on function public.bar_read(text,uuid,date) to authenticated;
revoke all on all functions in schema bar_private from public,anon,authenticated,service_role;

-- Write operations and grants are installed below.

create function bar_private.application_sales_stage(p jsonb,m uuid) returns uuid
language plpgsql security invoker set search_path=pg_catalog as $$
declare doc uuid; h uuid; first_day date; last_day date; prov text:=btrim(p->>'provider');
begin
 if length(prov) not between 1 and 100 or prov is null or jsonb_typeof(p->'rows') is distinct from 'array'
   or jsonb_array_length(p->'rows') not between 1 and 3000 then raise exception 'Raport POS incomplet sau prea mare'; end if;
 select min(business_day),max(business_day) into first_day,last_day
 from jsonb_to_recordset(p->'rows') as r(business_day date);
 if first_day is null or last_day-first_day>92 or last_day>=(now() at time zone 'Europe/Bucharest')::date then
   raise exception 'Raportul trebuie să acopere zile închise, pe cel mult 93 de zile';
 end if;
 doc:=bar_private.archive_upload('text/csv',p->>'file',m);
 insert into bar_private.sales_imports(document_id,provider,period_start,period_end,scope_key,granularity,status,uploaded_by)
 values(doc,prov,first_day,last_day,'bar_all','daily_product','review',m)
 on conflict (document_id,provider,scope_key,granularity,revision_no) do nothing returning id into h;
 if h is null then
   return (select id from bar_private.sales_imports where document_id=doc and provider=prov
     and scope_key='bar_all' and granularity='daily_product' and revision_no=1);
 end if;
 insert into bar_private.sales_import_days(import_id,business_day)
 select h,first_day+d from generate_series(0,last_day-first_day) d;
 insert into bar_private.sales_import_rows(import_id,row_no,business_day,external_product_code,product_id,quantity,gross_ron,vat_ron)
 select h,r.row_no,r.business_day,nullif(btrim(r.external_product_code),''),a.product_id,r.quantity,r.gross_ron,r.vat_ron
 from jsonb_to_recordset(p->'rows') as r(row_no integer,business_day date,external_product_code text,quantity numeric,gross_ron numeric,vat_ron numeric)
 left join bar_private.pos_aliases a on a.source_system=prov and a.external_code=r.external_product_code;
 return h;
end $$;

create function bar_private.application_invoice_save(p jsonb,m uuid) returns uuid
language plpgsql security invoker set search_path=pg_catalog as $$
declare doc uuid; supplier uuid; invoice uuid; cui text;
begin
 if jsonb_typeof(p->'lines') is distinct from 'array' or jsonb_array_length(p->'lines') not between 1 and 500 then
   raise exception 'Factura trebuie să aibă între 1 și 500 de linii'; end if;
 if nullif(p->>'id','') is not null then
   select id into invoice from bar_private.purchase_invoices where id=(p->>'id')::uuid and status='draft' for update;
   if not found then raise exception 'Factura trebuie să fie în stadiul Ciornă'; end if;
   update bar_private.purchase_invoices set invoice_number=btrim(p->>'number'),invoice_date=(p->>'date')::date,
     due_date=nullif(p->>'due','')::date,net_total=(p->>'net')::numeric,tax_total=(p->>'tax')::numeric,
     gross_total=(p->>'gross')::numeric where id=invoice;
   delete from bar_private.purchase_invoice_lines where invoice_id=invoice;
 else
   doc:=bar_private.archive_upload('application/pdf',p->>'file',m);
   perform id from bar_private.source_documents where id=doc for update;
   select id into invoice from bar_private.purchase_invoices where document_id=doc;
   if found then return invoice; end if;
   cui:=upper(regexp_replace(btrim(p->>'supplier_tax'),'[[:space:]]+','','g'));
   cui:=regexp_replace(cui,'^RO','');
   if cui is null or cui !~ '^[0-9]{2,10}$' then raise exception 'CUI furnizor nevalid'; end if;
   insert into bar_private.suppliers(legal_name,tax_id_normalized)
   values(btrim(p->>'supplier_name'),cui) on conflict (country_code,tax_id_normalized) do nothing returning id into supplier;
   if supplier is null then select id into supplier from bar_private.suppliers where country_code='RO' and tax_id_normalized=cui; end if;
   insert into bar_private.purchase_invoices(supplier_id,document_id,invoice_number,invoice_date,due_date,net_total,tax_total,gross_total)
   values(supplier,doc,btrim(p->>'number'),(p->>'date')::date,nullif(p->>'due','')::date,(p->>'net')::numeric,(p->>'tax')::numeric,(p->>'gross')::numeric)
   returning id into invoice;
 end if;
 insert into bar_private.purchase_invoice_lines(invoice_id,line_no,description,quantity_document,unit_document,quantity_base,
   stock_item_id,net_amount,tax_amount,vat_rate,recoverable_tax_amount,line_kind)
 select invoice, row_number() over(order by l.n),btrim(l.x->>'description'),(l.x->>'quantity_document')::numeric,
   btrim(l.x->>'unit_document'),nullif(l.x->>'quantity_base','')::numeric,nullif(l.x->>'stock_item_id','')::uuid,
   (l.x->>'net_amount')::numeric,(l.x->>'tax_amount')::numeric,nullif(l.x->>'vat_rate','')::numeric,
   nullif(l.x->>'recoverable_tax_amount','')::numeric,coalesce(l.x->>'line_kind','unclassified')
 from jsonb_array_elements(p->'lines') with ordinality l(x,n);
 return invoice;
end $$;

create function bar_private.application_inventory(p_action text,p jsonb,m bar_private.members) returns jsonb
language plpgsql security invoker set search_path=pg_catalog as $$
declare item uuid; h uuid; k text; day date;
begin
 case p_action
 when 'stock.thresholds' then
   update bar_private.stock_items set reorder_point=nullif(p->>'reorder','')::numeric,
      safety_stock=nullif(p->>'safety','')::numeric where id=(p->>'id')::uuid returning id into item;
   if not found then raise exception 'Material inexistent'; end if;
   insert into bar_private.audit_log(member_id,action,entity_type,entity_id) values(m.id,p_action,'stock_item',item::text);
   return to_jsonb(item);
 when 'receipt.post' then
   if jsonb_typeof(p->'lines') is distinct from 'array' or jsonb_array_length(p->'lines') not between 1 and 500 then
      raise exception 'Selectează cantitățile recepționate'; end if;
   h:=(p->>'id')::uuid;
   perform pg_advisory_xact_lock(1963,701);
   if exists(select 1 from bar_private.receipts where id=h and invoice_id=(p->>'invoice')::uuid and status='posted') then return to_jsonb(h); end if;
   insert into bar_private.receipts(id,invoice_id,received_at) values(h,(p->>'invoice')::uuid,((p->>'at')::timestamp at time zone 'Europe/Bucharest'));
   insert into bar_private.receipt_lines(receipt_id,invoice_line_id,quantity_base)
   select h,l.line_id,l.quantity from jsonb_to_recordset(p->'lines') as l(line_id uuid,quantity numeric);
   perform bar_private.post_receipt(h,m.id);
   return to_jsonb(h);
 when 'count.save' then
   if jsonb_typeof(p->'lines') is distinct from 'array' or jsonb_array_length(p->'lines') not between 1 and 500 then
     raise exception 'Inventarul trebuie să aibă cantități măsurate'; end if;
   h:=(p->>'id')::uuid; k:=p->>'kind';
   if k<>'opening' then raise exception 'Alege tipul Inventar de deschidere'; end if;
   if ((p->>'at')::timestamp at time zone 'Europe/Bucharest')>clock_timestamp() then raise exception 'Momentul inventarului este în viitor'; end if;
   insert into bar_private.stock_counts(id,counted_at,counted_by,count_kind)
   values(h,((p->>'at')::timestamp at time zone 'Europe/Bucharest'),m.id,k) on conflict (id) do nothing;
   if not found then return to_jsonb(h); end if;
   insert into bar_private.stock_count_lines(count_id,stock_item_id,counted_quantity,opening_value_ron,opening_cost_evidence)
   select h,l.stock_item_id,l.quantity,
     case when m.role in ('admin','finance') then l.opening_value_ron end,
     case when m.role in ('admin','finance') then l.cost_evidence end
   from jsonb_to_recordset(p->'lines') as l(stock_item_id uuid,quantity numeric,opening_value_ron numeric,cost_evidence text);
   insert into bar_private.audit_log(member_id,action,entity_type,entity_id) values(m.id,p_action,'stock_count',h::text);
   return to_jsonb(h);
 when 'count.post' then
   if m.role not in ('admin','finance') then raise exception 'Acces financiar necesar' using errcode='42501'; end if;
   day:=(p->>'day')::date;
   return to_jsonb(bar_private.post_opening_count((p->>'id')::uuid,day,m.id));
 else raise exception 'Acțiune necunoscută' using errcode='22023';
 end case;
end $$;

create function bar_private.application_recipe(p_action text,p jsonb,m uuid) returns jsonb
language plpgsql security invoker set search_path=pg_catalog as $$
declare r bar_private.recipe_versions; start_at timestamptz; at_day date; product uuid;
begin
 product:=(p->>'product')::uuid;
 perform id from bar_private.products where id=product and active for update;
 if not found then raise exception 'Produs inactiv sau inexistent'; end if;
 if p_action='recipe.create' then
   select * into r from bar_private.recipe_versions where product_id=product and status='draft' order by version_no desc limit 1;
   if not found then
     insert into bar_private.recipe_versions(product_id,version_no,source_ref)
     select product,coalesce(max(version_no),0)+1,'manual-review' from bar_private.recipe_versions where product_id=product returning * into r;
     insert into bar_private.recipe_lines(recipe_id,stock_item_id,quantity_base)
     select r.id,stock_item_id,quantity_base from bar_private.recipe_lines
     where recipe_id=(select id from bar_private.recipe_versions where product_id=product and status='published' order by version_no desc limit 1);
   end if;
   return to_jsonb(r.id);
 end if;
 select * into r from bar_private.recipe_versions where id=(p->>'id')::uuid and product_id=product for update;
 if not found or r.status<>'draft' then raise exception 'Rețeta trebuie să fie în stadiul Ciornă'; end if;
 if jsonb_typeof(p->'lines') is distinct from 'array' or jsonb_array_length(p->'lines') not between 1 and 200 then
   raise exception 'Rețeta trebuie să aibă ingrediente'; end if;
 delete from bar_private.recipe_lines where recipe_id=r.id;
 insert into bar_private.recipe_lines(recipe_id,stock_item_id,quantity_base)
 select r.id,stock_item_id,quantity_base from jsonb_to_recordset(p->'lines') as l(stock_item_id uuid,quantity_base numeric);
 if exists(select 1 from bar_private.recipe_lines l join bar_private.stock_items i on i.id=l.stock_item_id where l.recipe_id=r.id and not i.active) then
   raise exception 'Rețeta conține un ingredient inactiv'; end if;
 if p_action='recipe.publish' then
   at_day:=(p->>'day')::date;
   if at_day is null or at_day<(clock_timestamp() at time zone 'Europe/Bucharest')::date then raise exception 'Data trebuie să fie astăzi sau în viitor'; end if;
   start_at:=at_day::timestamp at time zone 'Europe/Bucharest';
   update bar_private.recipe_versions set valid_until=start_at where product_id=product and status='published' and valid_until is null;
   update bar_private.recipe_versions set status='published',valid_from=start_at where id=r.id;
 end if;
 insert into bar_private.audit_log(member_id,action,entity_type,entity_id) values(m,p_action,'recipe',r.id::text);
 return to_jsonb(r.id);
end $$;

create function bar_private.application_finance(p_action text,p jsonb,m uuid) returns jsonb
language plpgsql security invoker set search_path=pg_catalog as $$
declare month date:=(p->>'month')::date; item uuid; checked date;
begin
 case p_action
 when 'finance.setup' then
   insert into bar_private.finance_months(month_start,planned_open_days,expected_net_to_gross_ratio,expected_cogs_pct_net,
      expected_variable_pct_net,expected_noncommercial_pct_net,tax_regime,tax_rate_pct,tax_note)
   values(month,(p->>'open_days')::int,(p->>'ratio')::numeric,(p->>'cogs')::numeric,(p->>'variable')::numeric,
      (p->>'noncommercial')::numeric,p->>'tax_regime',nullif(p->>'tax_rate','')::numeric,nullif(btrim(p->>'tax_note'),''))
   on conflict(month_start) do update set planned_open_days=excluded.planned_open_days,
      expected_net_to_gross_ratio=excluded.expected_net_to_gross_ratio,expected_cogs_pct_net=excluded.expected_cogs_pct_net,
      expected_variable_pct_net=excluded.expected_variable_pct_net,expected_noncommercial_pct_net=excluded.expected_noncommercial_pct_net,
      tax_regime=excluded.tax_regime,tax_rate_pct=excluded.tax_rate_pct,tax_note=excluded.tax_note where finance_months.status='draft';
   if not found then raise exception 'Luna aprobată nu se poate reconfigura'; end if;
 when 'finance.review' then
   checked:=(p->>'through')::date;
   if checked is null or checked<month or checked>=(month+interval '1 month')::date
     or checked>=(clock_timestamp() at time zone 'Europe/Bucharest')::date then raise exception 'Data trebuie să fie o zi închisă din luna aleasă'; end if;
   update bar_private.finance_months set expense_review_through=greatest(expense_review_through,checked)
   where month_start=month and status<>'closed';
   if not found then raise exception 'Lună inexistentă sau închisă'; end if;
 when 'finance.reserve' then
   checked:=(p->>'day')::date;
   if checked<month or checked>=(month+interval '1 month')::date or checked>(now() at time zone 'Europe/Bucharest')::date then
     raise exception 'Data soldului trebuie să fie în luna selectată și să nu fie în viitor';
   end if;
   insert into bar_private.cash_reserves values(month,checked,(p->>'available')::numeric,(p->>'target')::numeric,btrim(p->>'note'),m)
   on conflict(month_start) do update set measured_day=excluded.measured_day,available_ron=excluded.available_ron,
     target_ron=excluded.target_ron,source_note=excluded.source_note,recorded_by=excluded.recorded_by
   where cash_reserves.measured_day<=excluded.measured_day;
   if not found then raise exception 'Există deja un sold mai recent'; end if;
 when 'finance.approve' then return to_jsonb(bar_private.approve_finance_month(month,m));
 when 'budget.save' then
   perform 1 from bar_private.finance_months where month_start=month and status='draft' for update;
   if not found then raise exception 'Bugetul necesită o lună în stadiul Ciornă'; end if;
   insert into bar_private.expense_budget_lines(month_start,category_id,label,planned_cost_ron,basis,basis_note,finalized)
   values(month,(p->>'category')::uuid,btrim(p->>'label'),(p->>'cost')::numeric,p->>'basis',btrim(p->>'note'),(p->>'finalized')::boolean)
   on conflict(month_start,category_id,label) do update set planned_cost_ron=excluded.planned_cost_ron,basis=excluded.basis,
     basis_note=excluded.basis_note,finalized=excluded.finalized returning id into item;
 when 'expense.save' then
   insert into bar_private.expense_entries(category_id,incurred_date,label,net_ron,vat_ron,recoverable_vat_ron,
     allocation_pct,allocation_note,source_kind,source_ref,budget_line_id,created_by)
   values((p->>'category')::uuid,(p->>'day')::date,btrim(p->>'label'),(p->>'net')::numeric,(p->>'tax')::numeric,
     (p->>'recoverable_tax')::numeric,(p->>'allocation')::numeric,btrim(p->>'note'),'manual',btrim(p->>'reference'),
     nullif(p->>'budget','')::uuid,m)
   on conflict(source_kind,source_ref) do nothing returning id into item;
   if item is null then raise exception 'Cheltuiala cu această referință există deja'; end if;
 when 'expense.confirm' then return to_jsonb(bar_private.confirm_expense((p->>'id')::uuid,m));
 else raise exception 'Acțiune necunoscută' using errcode='22023';
 end case;
 insert into bar_private.audit_log(member_id,action,entity_type,entity_id) values(m,p_action,'finance',coalesce(item::text,month::text));
 return to_jsonb(coalesce(item::text,month::text));
end $$;

create function bar_private.application_sales_write(p_action text,p jsonb,m uuid) returns jsonb
language plpgsql security invoker set search_path=pg_catalog as $$
declare h uuid:=(p->>'id')::uuid; day date:=(p->>'day')::date; r record; prov text;
begin
 case p_action
 when 'sales.stage' then return to_jsonb(bar_private.application_sales_stage(p,m));
 when 'sales.review' then
   perform 1 from bar_private.sales_imports where id=h and status in ('draft','review') for update;
   if not found then raise exception 'Raportul nu este în revizie'; end if;
   if jsonb_typeof(p->'rows') is distinct from 'array' or jsonb_array_length(p->'rows')>3000 then raise exception 'Linii nevalide'; end if;
   if jsonb_typeof(p->'days') is distinct from 'array' or jsonb_array_length(p->'days')>93 then raise exception 'Zile nevalide'; end if;
   select provider into prov from bar_private.sales_imports where id=h;
   for r in select * from jsonb_to_recordset(p->'rows') as l(id uuid,product_id uuid,classification text,stock_effect text,reason text,consumption_day date,vat_ron numeric,save_alias boolean)
   loop
     update bar_private.sales_import_rows set product_id=r.product_id,classification=r.classification,stock_effect=r.stock_effect,
       stock_effect_reason=nullif(btrim(r.reason),''),consumption_day=r.consumption_day,vat_ron=r.vat_ron where id=r.id and import_id=h;
     if not found then raise exception 'Linie din afara raportului'; end if;
     if r.save_alias and r.product_id is not null then
       insert into bar_private.pos_aliases(source_system,external_code,product_id)
       select prov,external_product_code,r.product_id from bar_private.sales_import_rows where id=r.id and external_product_code is not null
       on conflict(source_system,external_code) do update set product_id=excluded.product_id;
     end if;
   end loop;
   update bar_private.sales_import_days d set declared_zero=l.declared_zero,commercial_gross_control_ron=l.gross,
     commercial_vat_control_ron=l.vat,control_note=nullif(btrim(l.note),'')
   from jsonb_to_recordset(p->'days') as l(day date,declared_zero boolean,gross numeric,vat numeric,note text)
   where d.import_id=h and d.business_day=l.day;
   insert into bar_private.audit_log(member_id,action,entity_type,entity_id) values(m,p_action,'sales_import',h::text);
   return to_jsonb(h);
 when 'sales.approve' then return to_jsonb(bar_private.approve_sales_import(h,m,coalesce((p->>'replace')::boolean,false),p->>'reason'));
 when 'sales.post' then return to_jsonb(bar_private.post_sales_day(h,day,m));
 else raise exception 'Acțiune necunoscută' using errcode='22023';
 end case;
end $$;

create function public.bar_write(p_action text,p jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare m bar_private.members; obj uuid;
begin
 if jsonb_typeof(p) is distinct from 'object' then raise exception 'Date nevalide' using errcode='22023'; end if;
 if p_action in ('receipt.post','count.save','count.post','stock.thresholds') then
   m:=bar_private.application_member(array['admin','operations','finance']);
   return bar_private.application_inventory(p_action,p,m);
 end if;
 m:=bar_private.application_member(array['admin','finance']);
 case p_action
 when 'recipe.create','recipe.save','recipe.publish' then return bar_private.application_recipe(p_action,p,m.id);
 when 'invoice.save' then
   obj:=bar_private.application_invoice_save(p,m.id);
   insert into bar_private.audit_log(member_id,action,entity_type,entity_id) values(m.id,p_action,'invoice',obj::text);
   return to_jsonb(obj);
 when 'invoice.validate' then return to_jsonb(bar_private.validate_purchase_invoice((p->>'id')::uuid,m.id));
 when 'sales.stage','sales.review','sales.approve','sales.post' then return bar_private.application_sales_write(p_action,p,m.id);
 when 'finance.setup','finance.review','finance.reserve','finance.approve','budget.save','expense.save','expense.confirm' then
   return bar_private.application_finance(p_action,p,m.id);
 else raise exception 'Acțiune necunoscută' using errcode='22023';
 end case;
end $$;
revoke all on function public.bar_write(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.bar_write(text,jsonb) to authenticated;
revoke all on all functions in schema bar_private from public,anon,authenticated,service_role;
commit;
