begin;

create function bar_private.confirm_invoice_receipt(p jsonb,m bar_private.members) returns jsonb
language plpgsql security invoker set search_path=pg_catalog as $$
declare
 h uuid:=(p->>'id')::uuid; stock_count uuid; at_local timestamp;
 at_real timestamptz; receipt_id uuid; pending jsonb; item uuid;
begin
 -- Archive before locking inventory, matching the ordinary invoice save order.
 if h is null then h:=bar_private.application_invoice_save(p,m.id); end if;
 perform pg_advisory_xact_lock(1963,701);
 perform 1 from bar_private.purchase_invoices where id=h for update;
 if not found then raise exception 'Factura nu există.'; end if;
 if nullif(p->>'id','') is not null and jsonb_typeof(p->'lines')='array'
    and exists(select 1 from bar_private.purchase_invoices where id=h and status='draft') then
   perform bar_private.application_invoice_save(p,m.id);
 end if;
 at_local:=nullif(p->>'at','')::timestamp;
 at_real:=at_local at time zone 'Europe/Bucharest';
 if at_real is null or at_real>clock_timestamp() then raise exception 'Verifică data și ora primirii.'; end if;
 -- Choosing a material on the confirmed invoice also confirms use of that catalog entry.
 for item in select distinct l.stock_item_id from bar_private.purchase_invoice_lines l
   join bar_private.stock_items s on s.id=l.stock_item_id
   where l.invoice_id=h and l.line_kind='stock' and not s.active order by 1
 loop
   perform 1 from bar_private.stock_items where id=item for update;
   if exists(select 1 from bar_private.stock_items where id=item and not active) then
     perform bar_private.purchase_setup('catalog.stock.enable',jsonb_build_object('id',item),m.id);
   end if;
 end loop;
 perform bar_private.validate_purchase_invoice(h,m.id);
 select jsonb_agg(jsonb_build_object('line_id',x.id,'quantity',x.qty)) into pending
 from (select l.id,l.quantity_base-coalesce(sum(rl.quantity_base) filter(where r.status='posted'),0) as qty
   from bar_private.purchase_invoice_lines l
   left join bar_private.receipt_lines rl on rl.invoice_line_id=l.id
   left join bar_private.receipts r on r.id=rl.receipt_id
   where l.invoice_id=h and l.line_kind='stock'
   group by l.id) x where x.qty>0;
 if pending is null then return jsonb_build_object('invoice',h,'received',false); end if;
 if exists(select 1 from bar_private.purchase_invoice_lines l
   join jsonb_to_recordset(pending) q(line_id uuid) on q.line_id=l.id
   left join bar_private.stock_openings o on o.stock_item_id=l.stock_item_id
   where o.stock_item_id is null or o.effective_day>at_local::date) then
   if not coalesce((p->>'zero_opening')::boolean,false)
     or exists(select 1 from bar_private.purchase_invoice_lines l
       join jsonb_to_recordset(pending) q(line_id uuid) on q.line_id=l.id
       join bar_private.stock_openings o on o.stock_item_id=l.stock_item_id where o.effective_day>at_local::date) then
     raise exception 'Lipsește stocul inițial la data primirii. Confirmă că era zero pentru articolele noi sau înregistrează inventarul de deschidere.';
   end if;
   insert into bar_private.stock_counts(counted_at,counted_by,count_kind)
     values(at_real,m.id,'opening') returning id into stock_count;
   insert into bar_private.stock_count_lines(count_id,stock_item_id,counted_quantity,opening_value_ron,opening_cost_evidence)
     select distinct stock_count,l.stock_item_id,0,0,'Stoc zero înainte de prima recepție, confirmat la factură'
     from bar_private.purchase_invoice_lines l join jsonb_to_recordset(pending) q(line_id uuid) on q.line_id=l.id
     where not exists(select 1 from bar_private.stock_openings o where o.stock_item_id=l.stock_item_id);
   perform bar_private.post_opening_count(stock_count,at_local::date,m.id);
 end if;
 receipt_id:=gen_random_uuid();
 perform bar_private.application_inventory('receipt.post',
   jsonb_build_object('invoice',h,'id',receipt_id,'at',at_local,'lines',pending),m);
 return jsonb_build_object('invoice',h,'received',true);
end $$;

create function bar_private.confirm_bottle_mapping(p_product uuid,p_item uuid,p_day date,p_actor uuid) returns void
language plpgsql security invoker set search_path=pg_catalog as $$
declare r uuid; product_kind text; product_active boolean; existing uuid;
begin
 select kind,active into product_kind,product_active from bar_private.products where id=p_product for update;
 if not found or p_day is null or (product_active and product_kind<>'direct') then
   raise exception 'Asocierea unei bucăți se folosește doar la produse vândute direct.';
 end if;
 if not exists(select 1 from bar_private.stock_items where id=p_item and active and base_unit='pcs') then
   raise exception 'Alege un articol activ de stoc, gestionat în bucăți.';
 end if;
 select id into existing from bar_private.recipe_versions where product_id=p_product and status='published'
   and valid_from<=p_day::timestamp at time zone 'Europe/Bucharest'
   and (valid_until is null or valid_until>=(p_day+1)::timestamp at time zone 'Europe/Bucharest');
 if existing is not null and (select count(*)=1 and bool_and(stock_item_id=p_item and quantity_base=1)
   from bar_private.recipe_lines where recipe_id=existing) then return; end if;
 if exists(select 1 from bar_private.recipe_versions where product_id=p_product and status='published') then
   raise exception 'Produsul are deja o rețetă publicată. Verifică asocierea în Nomenclator.';
 end if;
 if not product_active then
   perform bar_private.purchase_setup('catalog.product.enable',jsonb_build_object('id',p_product,'kind','direct'),p_actor);
 end if;
 insert into bar_private.recipe_versions(product_id,version_no,source_ref)
   select p_product,coalesce(max(version_no),0)+1,'confirmed-pos-bottle' from bar_private.recipe_versions where product_id=p_product
   returning id into r;
 insert into bar_private.recipe_lines(recipe_id,stock_item_id,quantity_base) values(r,p_item,1);
 update bar_private.recipe_versions set status='published',valid_from=(p_day::timestamp at time zone 'Europe/Bucharest') where id=r;
 insert into bar_private.audit_log(member_id,action,entity_type,entity_id,details)
   values(p_actor,'pos.bottle.map','product',p_product::text,jsonb_build_object('stock_item',p_item,'effective_day',p_day));
end $$;

create function bar_private.confirm_sales_stock(p jsonb,m uuid) returns jsonb
language plpgsql security invoker set search_path=pg_catalog as $$
declare h uuid:=(p->>'id')::uuid; d date; n integer:=0; row_status text; mapping record;
begin
 -- Use the same lock order as approve and post to avoid a report/ledger deadlock.
 perform pg_advisory_xact_lock(1963,701);
 select status into row_status from bar_private.sales_imports where id=h for update;
 if not found then raise exception 'Raportul nu există.'; end if;
 if row_status in ('draft','review') then
   perform bar_private.application_sales_write('sales.review',p,m);
   perform bar_private.application_sales_write('sales.approve',p,m);
   for mapping in select r.product_id,l.stock_item_id,min(r.consumption_day) as day
     from jsonb_to_recordset(p->'rows') l(id uuid,stock_item_id uuid)
     join bar_private.sales_import_rows r on r.id=l.id and r.import_id=h and r.stock_effect='consume'
     where l.stock_item_id is not null group by r.product_id,l.stock_item_id order by r.product_id,l.stock_item_id
   loop
     perform bar_private.confirm_bottle_mapping(mapping.product_id,mapping.stock_item_id,mapping.day,m);
   end loop;
 end if;
 for d in select business_day from bar_private.sales_import_days where import_id=h order by business_day
 loop
   n:=n+bar_private.post_sales_day(h,d,m);
 end loop;
 return to_jsonb(n);
end $$;

revoke all on function bar_private.confirm_invoice_receipt(jsonb,bar_private.members),
 bar_private.confirm_bottle_mapping(uuid,uuid,date,uuid),
 bar_private.confirm_sales_stock(jsonb,uuid) from public,anon,authenticated,service_role;

create or replace function public.bar_write(p_action text,p jsonb)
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
 when 'forecast.settings','catalog.stock.enable','catalog.product.enable'
   then return bar_private.purchase_setup(p_action,p,m.id);
 when 'catalog.spec.map' then return bar_private.application_spec_mapping(p,m.id);
 when 'catalog.stock.rename' then return bar_private.application_stock_rename(p,m.id);
 when 'recipe.create','recipe.save','recipe.publish' then return bar_private.application_recipe(p_action,p,m.id);
 when 'invoice.save' then
   obj:=bar_private.application_invoice_save(p,m.id);
   insert into bar_private.audit_log(member_id,action,entity_type,entity_id) values(m.id,p_action,'invoice',obj::text);
   return to_jsonb(obj);
 when 'invoice.receive' then return bar_private.confirm_invoice_receipt(p,m);
 when 'sales.approve_post' then return bar_private.confirm_sales_stock(p,m.id);
 when 'invoice.validate' then return to_jsonb(bar_private.validate_purchase_invoice((p->>'id')::uuid,m.id));
 when 'sales.stage','sales.review','sales.approve','sales.post' then return bar_private.application_sales_write(p_action,p,m.id);
 when 'finance.setup','finance.review','finance.reserve','finance.approve','budget.save','expense.save','expense.confirm' then
   return bar_private.application_finance(p_action,p,m.id);
 else raise exception 'Acțiune necunoscută' using errcode='22023';
 end case;
end $$;

create or replace function public.bar_read(p_view text,p_id uuid default null,p_date date default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare m bar_private.members; result jsonb;
begin
 m:=bar_private.application_member(array['admin','operations','finance'],p_view='session');
 if p_view='session' then return jsonb_build_object('name',m.display_name,'role',m.role); end if;
 if p_view='forecast' then return bar_private.purchase_forecast(); end if;
 if p_view='invoice-reference' then
   if m.role not in ('admin','finance') then raise exception 'Acces financiar necesar' using errcode='42501'; end if;
   return (select jsonb_build_object('supplier_name',s.legal_name,'supplier_tax',s.tax_id_normalized,
     'number',e.invoice_number,'date',e.invoice_date,'due',e.due_date,'net',e.net_total,'tax',e.tax_total,
     'gross',e.gross_total,'lines',(select jsonb_agg(jsonb_build_object(
       'description',l.description,'quantity_document',l.document_qty,'unit_document',l.document_unit,
       'net_amount',l.net_ron,'tax_amount',l.tax_ron,'vat_rate',l.vat_rate,
       'line_kind',case when l.line_kind='deposit' and l.tax_ron=0 then 'deposit'
         when l.line_kind='stock' then 'stock' else 'unclassified' end,
       'stock_item_id',case when l.line_kind='stock' then l.stock_item_id end,
       'quantity_base',case when l.line_kind='stock' and l.stock_item_id is not null
         then l.document_qty*l.base_qty_per_document_unit end,
       'recoverable_tax_amount',case when l.tax_ron=0 then 0 end) order by l.line_no)
     from bar_private.purchase_cost_evidence_lines l where l.evidence_id=e.id))
   from bar_private.purchase_cost_evidence e join bar_private.suppliers s on s.id=e.supplier_id where e.id=p_id);
 end if;
 result:=bar_private.application_read(p_view,p_id,p_date,m);
 if p_view='sales-report' and result is not null then
   return result||jsonb_build_object('source_media',(select media_type from bar_private.source_documents
     where id=(result->>'document_id')::uuid));
 end if;
 return result;
end $$;

create or replace function bar_private.approve_sales_import(p_import uuid,p_actor uuid,p_replace_existing boolean,p_reason text) returns integer
language plpgsql security invoker set search_path=pg_catalog as $$
declare h bar_private.sales_imports%rowtype; d record; oldc bar_private.sales_day_coverage%rowtype; oldh bar_private.sales_imports%rowtype; post bar_private.sales_day_postings%rowtype; m record; gross numeric; tax numeric; missing_vat integer; nr integer; reversed_count integer; n integer:=0;
begin
 perform 1 from bar_private.members where id=p_actor and active and role in ('admin','finance') for share;
 if not found then raise exception 'Unauthorized actor'; end if;
 perform pg_advisory_xact_lock(1963,701);
 select * into h from bar_private.sales_imports where id=p_import for update;
 if not found then raise exception 'Import missing'; end if;
 if h.status='validated' then return 0; end if;
 if h.status not in ('draft','review') or h.scope_key<>'bar_all' or (h.period_end>(clock_timestamp() at time zone 'Europe/Bucharest')::date
 or (h.period_end=(clock_timestamp() at time zone 'Europe/Bucharest')::date
 and not exists(select 1 from bar_private.source_documents where id=h.document_id and media_type='image/jpeg'))) then raise exception 'Requires closed days and consolidated Bar scope'; end if;
 if h.revision_no>1 and not exists(select 1 from bar_private.sales_imports prev where prev.id=h.supersedes_import_id and prev.document_id=h.document_id and prev.provider=h.provider and prev.scope_key=h.scope_key and prev.granularity=h.granularity and prev.revision_no<h.revision_no) then raise exception 'Revision requires previous matching import'; end if;
 if (select count(*) from bar_private.sales_import_days where import_id=h.id)<>h.period_end-h.period_start+1
 or exists(select 1 from bar_private.sales_import_days where import_id=h.id and business_day not between h.period_start and h.period_end) then raise exception 'Every covered day must be explicitly declared, including zero days'; end if;
 if exists(select 1 from bar_private.sales_import_rows r where r.import_id=h.id and not exists(select 1 from bar_private.sales_import_days sd where sd.import_id=h.id and sd.business_day=r.business_day)) then raise exception 'Row outside declared report days'; end if;
 if exists(select 1 from bar_private.sales_import_rows r where r.import_id=h.id and (
 r.classification='unresolved' or
 (r.classification in ('commercial','tip','deposit') and r.gross_ron<0) or
 (r.classification in ('refund','deposit_refund') and r.gross_ron>0) or
 (r.classification in ('tip','void','deposit','deposit_refund') and r.stock_effect<>'none') or
 (r.classification='refund' and r.stock_effect='consume') or
 (r.stock_effect='consume' and (h.granularity='daily_total' or r.classification not in ('commercial','protocol','staff') or r.quantity is null or r.quantity<=0 or r.consumption_day is null or r.consumption_day>r.business_day or (r.classification='commercial' and r.consumption_day<>r.business_day))) or
 (r.stock_effect='consume' and r.consumption_day<>r.business_day and length(btrim(coalesce(r.stock_effect_reason,'')))=0) or
 (r.stock_effect='none' and r.classification in ('commercial','protocol','staff','refund') and length(btrim(coalesce(r.stock_effect_reason,'')))=0) or
 (r.stock_effect<>'consume' and r.consumption_day is not null) or
 (h.granularity='daily_total' and r.stock_effect<>'none')
 )) then raise exception 'Unresolved or inconsistent sales classification, sign, or stock treatment'; end if;
 if exists(select 1 from bar_private.sales_import_rows r join bar_private.pos_aliases a on a.source_system=h.provider and a.external_code=r.external_product_code where r.import_id=h.id and r.product_id is not null and r.product_id<>a.product_id) then raise exception 'Mapped product conflicts with registered POS alias'; end if;
 if exists(select external_line_key from bar_private.sales_import_rows where import_id=h.id and external_line_key is not null group by external_line_key having count(*)>1) then raise exception 'Duplicate external transaction line'; end if;
 for d in select * from bar_private.sales_import_days where import_id=h.id order by business_day
 loop
 select count(*),coalesce(sum(gross_ron) filter(where classification in ('commercial','refund')),0),coalesce(sum(vat_ron) filter(where classification in ('commercial','refund')),0),
 count(*) filter(where classification in ('commercial','refund') and vat_ron is null)
 into nr,gross,tax,missing_vat from bar_private.sales_import_rows where import_id=h.id and business_day=d.business_day;
 if (d.declared_zero and nr<>0) or (not d.declared_zero and nr=0) then raise exception 'Zero-sales declaration inconsistent'; end if;
 if d.commercial_gross_control_ron is not null and d.commercial_gross_control_ron<>gross then raise exception 'Gross sales control total mismatch'; end if;
 if d.commercial_vat_control_ron is not null and (missing_vat<>0 or d.commercial_vat_control_ron<>tax) then raise exception 'VAT control total mismatch'; end if;
 if d.commercial_gross_control_ron is null and length(btrim(coalesce(d.control_note,'')))=0 then raise exception 'Missing control total must be explicitly noted'; end if;
 select * into oldc from bar_private.sales_day_coverage where business_day=d.business_day and scope_key=h.scope_key for update;
 if found then
 if not coalesce(p_replace_existing,false) or length(btrim(coalesce(p_reason,'')))=0 then raise exception 'Day already approved; explicit replacement reason required'; end if;
 select * into oldh from bar_private.sales_imports where id=oldc.import_id;
 if oldh.granularity<>'daily_total' and h.granularity='daily_total' then raise exception 'Cannot replace detailed day with total-only report'; end if;
 select sp.* into post from bar_private.sales_day_postings sp where sp.import_id=oldc.import_id and sp.business_day=d.business_day and sp.scope_key=h.scope_key and not exists(select 1 from bar_private.sales_day_posting_reversals pr where pr.posting_id=sp.id);
 if found then
 reversed_count:=0;
 for m in select sm.* from bar_private.effective_stock_movements sm join bar_private.sales_import_rows sr on sr.id=sm.sales_row_id
 where sr.import_id=oldc.import_id and sr.business_day=d.business_day and sm.movement_type in ('sale','protocol','staff') order by sm.id
 loop
 insert into bar_private.stock_movements(stock_item_id,effective_at,movement_type,quantity_delta,value_delta_ron,source_key,reverses_id,actor_id,reason)
 values(m.stock_item_id,m.effective_at,'reversal',-m.quantity_delta,-m.value_delta_ron,'sales-reversal:'||m.id,m.id,p_actor,p_reason);
 reversed_count:=reversed_count+1;
 end loop;
 if reversed_count<>post.movement_count then raise exception 'Posting reversal count mismatch'; end if;
 insert into bar_private.sales_day_posting_reversals(posting_id,replacement_import_id,reason,movement_count,reversed_by) values(post.id,h.id,p_reason,reversed_count,p_actor);
 end if;
 insert into bar_private.sales_coverage_history(business_day,scope_key,previous_import_id,replacement_import_id,previous_approved_by,previous_approved_at,replaced_by,reason)
 values(d.business_day,h.scope_key,oldc.import_id,h.id,oldc.approved_by,oldc.approved_at,p_actor,p_reason);
 update bar_private.sales_day_coverage set import_id=h.id,approved_by=p_actor,approved_at=clock_timestamp() where business_day=d.business_day and scope_key=h.scope_key;
 else
 insert into bar_private.sales_day_coverage(business_day,scope_key,import_id,approved_by) values(d.business_day,h.scope_key,h.id,p_actor);
 end if;
 n:=n+1;
 end loop;
 update bar_private.sales_imports set status='validated',validated_by=p_actor,validated_at=clock_timestamp() where id=h.id;
 insert into bar_private.audit_log(member_id,action,entity_type,entity_id,details) values(p_actor,'sales.import.approve','sales_import',h.id::text,jsonb_build_object('days',n,'replacement_authorized',coalesce(p_replace_existing,false)));
 return n;
end $$;

commit;
