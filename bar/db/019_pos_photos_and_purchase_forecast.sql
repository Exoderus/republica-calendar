-- Audited POS photo import and inventory-driven purchase estimates.
begin;

alter table bar_private.stock_items
 add column purchase_lead_days integer check(purchase_lead_days between 0 and 365),
 add column purchase_cover_days integer check(purchase_cover_days between 1 and 365);

create or replace function bar_private.archive_upload(p_media text,p_payload text,p_member uuid)
returns uuid language plpgsql security invoker set search_path=pg_catalog as $$
declare bytes bytea; digest text; doc uuid;
begin
 if p_media is null or p_media not in ('application/pdf','text/csv','image/jpeg') or p_payload is null or length(p_payload)>4194304 then
   raise exception 'Document nesuportat sau prea mare';
 end if;
 bytes:=decode(p_payload,'base64');
 if octet_length(bytes) not between 1 and 3145728 then raise exception 'Dimensiune document nevalidă'; end if;
 if p_media='application/pdf' and substring(bytes from 1 for 5)<>convert_to('%PDF-','UTF8') then
   raise exception 'Documentul trebuie să fie PDF';
 end if;
 if p_media='image/jpeg' and (substring(bytes from 1 for 3)<>decode('ffd8ff','hex')
    or substring(bytes from octet_length(bytes)-1 for 2)<>decode('ffd9','hex')) then
   raise exception 'Fotografia POS trebuie să fie JPEG';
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

create or replace function bar_private.application_sales_stage(p jsonb,m uuid) returns uuid
language plpgsql security invoker set search_path=pg_catalog as $$
declare doc uuid; h uuid; media text:=coalesce(p->>'media_type','text/csv'); first_day date; last_day date; today date:=(now() at time zone 'Europe/Bucharest')::date; prov text:=btrim(p->>'provider');
begin
 if length(prov) not between 1 and 100 or prov is null or jsonb_typeof(p->'rows') is distinct from 'array'
   or jsonb_array_length(p->'rows') not between 1 and 3000 then raise exception 'Raport POS incomplet sau prea mare'; end if;
 select min(business_day),max(business_day) into first_day,last_day
 from jsonb_to_recordset(p->'rows') as r(business_day date);
 if first_day is null or last_day-first_day>92 or last_day>today or (media='text/csv' and last_day=today) then
   raise exception 'Perioadă POS neacceptată. Un CSV poate conține cel mult 93 de zile închise';
 end if;
 if media not in ('text/csv','image/jpeg') then raise exception 'Format POS neacceptat'; end if;
 if media='image/jpeg' and (first_day<>last_day or jsonb_array_length(p->'rows')>300) then
   raise exception 'Fotografia POS trebuie să conțină o singură zi și cel mult 300 de poziții';
 end if;
 doc:=bar_private.archive_upload(media,p->>'file',m);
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
 select h,r.row_no,r.business_day,nullif(btrim(r.external_product_code),''),
   coalesce(a.product_id,case when media='image/jpeg' then chosen.id end),r.quantity,r.gross_ron,r.vat_ron
 from jsonb_to_recordset(p->'rows') as r(row_no integer,business_day date,external_product_code text,quantity numeric,gross_ron numeric,vat_ron numeric,product_id uuid)
 left join bar_private.pos_aliases a on a.source_system=prov and a.external_code=r.external_product_code
 left join bar_private.products chosen on chosen.id=r.product_id;
 return h;
end $$;

create function bar_private.purchase_forecast() returns jsonb
language sql stable security invoker set search_path=pg_catalog as $$
 with today as (
   select (now() at time zone 'Europe/Bucharest')::date as day
 ), covered as (
   select c.business_day from bar_private.sales_day_coverage c cross join today t
   join bar_private.sales_day_postings p using (import_id,business_day,scope_key)
   where c.scope_key='bar_all' and c.business_day>=t.day-30 and c.business_day<t.day
     and not exists(select 1 from bar_private.sales_day_posting_reversals r where r.posting_id=p.id)
 ), use_by_item as (
   select m.stock_item_id,sum(-m.quantity_delta) as used
   from bar_private.effective_stock_movements m
   join covered c on (m.effective_at at time zone 'Europe/Bucharest')::date=c.business_day
   where m.quantity_delta<0 and m.movement_type in ('sale','protocol','staff','waste')
   group by m.stock_item_id
 ), basis as (
   select i.id,i.name,i.base_unit,i.reorder_point,i.safety_stock,i.purchase_lead_days,i.purchase_cover_days,
     case when o.stock_item_id is not null then coalesce(b.quantity,o.quantity) end as quantity,
     (select count(*) from covered c where c.business_day>=o.effective_day) as observed_days,
     coalesce(u.used,0) as used,
     greatest(i.reorder_point,i.safety_stock,0) as stock_floor
   from bar_private.stock_items i left join bar_private.stock_openings o on o.stock_item_id=i.id
   left join bar_private.stock_balance b on b.stock_item_id=i.id
   left join use_by_item u on u.stock_item_id=i.id
   where i.active
 ), rates as (
   select basis.*,case when observed_days>=3 then used/observed_days end as daily_rate
   from basis
 ), thresholds as (
   select rates.*,
     case when quantity is null then null
          when quantity<=stock_floor then 0
          when daily_rate>0 then least(3650,ceil((quantity-stock_floor)/daily_rate))::int end as days_to_floor,
     case when quantity is not null and daily_rate>0
         then least(3650,ceil(greatest(0,quantity)/daily_rate))::int end as days_to_empty
   from rates
 ), projections as (
   select thresholds.*,case when days_to_floor=0 then 0
     when purchase_lead_days is not null then greatest(0,days_to_floor-purchase_lead_days) end as order_in_days,
     case when daily_rate is not null and purchase_lead_days is not null and purchase_cover_days is not null
     then greatest(0,ceil(stock_floor+daily_rate*(purchase_lead_days+purchase_cover_days)-quantity)) end as order_quantity
   from thresholds
 )
 select jsonb_build_object(
   'as_of', (select day from today),
   'covered_days', (select count(*) from covered),
   'inactive_materials', (select count(*) from bar_private.stock_items where not active),
   'items',coalesce((select jsonb_agg(to_jsonb(p)-'used'-'stock_floor' order by order_in_days nulls last,name,id)
     from projections p),'[]'::jsonb));
$$;

create function bar_private.purchase_setup(p_action text,p jsonb,m uuid) returns jsonb
language plpgsql security invoker set search_path=pg_catalog as $$
declare item uuid:=(p->>'id')::uuid; entity text;
begin
 case p_action
 when 'forecast.settings' then
   update bar_private.stock_items set purchase_lead_days=nullif(p->>'lead','')::int,
     purchase_cover_days=nullif(p->>'cover','')::int where id=item and active;
   entity:='stock_item';
 when 'catalog.stock.enable' then
   update bar_private.stock_items set active=true where id=item and not active;
   entity:='stock_item';
 when 'catalog.product.enable' then
   update bar_private.products set active=true,kind=p->>'kind' where id=item and not active;
   entity:='product';
 else raise exception 'Acțiune necunoscută' using errcode='22023';
 end case;
 if not found then raise exception 'Poziția nu există sau starea s-a schimbat'; end if;
 insert into bar_private.audit_log(member_id,action,entity_type,entity_id) values(m,p_action,entity,item::text);
 return to_jsonb(item);
end $$;

create or replace function public.bar_read(p_view text,p_id uuid default null,p_date date default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare m bar_private.members;
begin
 m:=bar_private.application_member(array['admin','operations','finance'],p_view='session');
 if p_view='session' then return jsonb_build_object('name',m.display_name,'role',m.role); end if;
 if p_view='forecast' then return bar_private.purchase_forecast(); end if;
 return bar_private.application_read(p_view,p_id,p_date,m);
end $$;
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
 when 'invoice.validate' then return to_jsonb(bar_private.validate_purchase_invoice((p->>'id')::uuid,m.id));
 when 'sales.stage','sales.review','sales.approve','sales.post' then return bar_private.application_sales_write(p_action,p,m.id);
 when 'finance.setup','finance.review','finance.reserve','finance.approve','budget.save','expense.save','expense.confirm' then
   return bar_private.application_finance(p_action,p,m.id);
 else raise exception 'Acțiune necunoscută' using errcode='22023';
 end case;
end $$;

revoke all on all functions in schema bar_private from public,anon,authenticated,service_role;

commit;
