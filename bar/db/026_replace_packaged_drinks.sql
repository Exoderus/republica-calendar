begin;

alter table bar_private.products add column archived boolean not null default false,
 add constraint products_archived_inactive check (not archived or not active);
alter table bar_private.stock_items add column archived boolean not null default false,
 add constraint stock_items_archived_inactive check (not archived or not active);

update bar_private.products p set active=false,archived=true
from bar_private.categories c
where c.id=p.category_id and c.code in ('donau:category:1050','donau:category:38','donau:category:3129');

update bar_private.stock_items set active=false,archived=true where sku in (
 'donau:material:11819','donau:material:11816','donau:material:11820',
 'donau:material:11852','donau:material:11627','donau:material:9601',
 'donau:material:11730','donau:material:9600','donau:material:11729',
 'donau:material:8417','donau:material:8416','donau:material:11858',
 'donau:material:11798','donau:material:8411','donau:material:11791','donau:material:11855'
);

insert into bar_private.categories(code,name)
 values ('bar:packaged-water','Apă îmbuteliată'),('bar:packaged-soft-drinks','Răcoritoare îmbuteliate');

create temporary table bar_drink_replacements(sku text primary key,name text,category text) on commit drop;

insert into bar_drink_replacements values
 ('bar:drink:aqua-carpatica-carbogazoasa','Aqua Carpatica - Carbogazoasa','bar:packaged-water'),
 ('bar:drink:aqua-carpatica-plata','Aqua Carpatica - Plata','bar:packaged-water'),
 ('bar:drink:pepsi','Pepsi','bar:packaged-soft-drinks'),
 ('bar:drink:pepsi-twist','Pepsi Twist','bar:packaged-soft-drinks'),
 ('bar:drink:pepsi-zero','Pepsi Zero','bar:packaged-soft-drinks'),
 ('bar:drink:mirinda','Mirinda','bar:packaged-soft-drinks'),
 ('bar:drink:mirinda-struguri','Mirinda Struguri','bar:packaged-soft-drinks'),
 ('bar:drink:mirinda-capsuni','Mirinda Capsuni','bar:packaged-soft-drinks'),
 ('bar:drink:7up-zero','7up Zero','bar:packaged-soft-drinks'),
 ('bar:drink:lipton-lamaie','Lipton Lamaie','bar:packaged-soft-drinks'),
 ('bar:drink:lipton-piersica','Lipton Piersica','bar:packaged-soft-drinks'),
 ('bar:drink:lipton-capsuni','Lipton Capsuni','bar:packaged-soft-drinks'),
 ('bar:drink:lipton-zmeura','Lipton Zmeura','bar:packaged-soft-drinks'),
 ('bar:drink:lipton-ceai-verde','Lipton Ceai Verde','bar:packaged-soft-drinks');

insert into bar_private.stock_items(sku,name,dimension,base_unit)
 select sku,name,'count','pcs' from bar_drink_replacements;
insert into bar_private.products(sku,name,category_id,kind)
 select d.sku,d.name,c.id,'direct' from bar_drink_replacements d join bar_private.categories c on c.code=d.category;

insert into bar_private.recipe_versions(product_id,version_no,source_ref)
 select p.id,1,'packaged-drinks-by-piece' from bar_private.products p join bar_drink_replacements d using(sku);
insert into bar_private.recipe_lines(recipe_id,stock_item_id,quantity_base)
 select r.id,i.id,1 from bar_private.recipe_versions r
 join bar_private.products p on p.id=r.product_id join bar_drink_replacements d using(sku)
 join bar_private.stock_items i on i.sku=d.sku;
update bar_private.recipe_versions set status='published',
 valid_from=date '2026-12-10'::timestamp at time zone 'Europe/Bucharest'
 where source_ref='packaged-drinks-by-piece';

create or replace function public.bar_read(p_view text,p_id uuid default null,p_date date default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare m bar_private.members; result jsonb;
begin
 m:=bar_private.application_member(array['admin','operations','finance'],p_view='session');
 if p_view='session' then return jsonb_build_object('name',m.display_name,'role',m.role); end if;
 if p_view='forecast' then
   return bar_private.purchase_forecast()||jsonb_build_object('inactive_materials',
     (select count(*) from bar_private.stock_items where not active and not archived));
 end if;
 if p_view='invoice-reference' then
   if m.role not in ('admin','finance') then raise exception 'Acces financiar necesar' using errcode='42501'; end if;
   return (select jsonb_build_object('supplier_name',s.legal_name,'supplier_tax',s.tax_id_normalized,
     'number',e.invoice_number,'date',e.invoice_date,'due',e.due_date,'net',e.net_total,'tax',e.tax_total,
     'gross',e.gross_total,'lines',(select jsonb_agg(jsonb_build_object(
       'description',l.description,'quantity_document',l.document_qty,'unit_document',l.document_unit,
       'net_amount',l.net_ron,'tax_amount',l.tax_ron,'vat_rate',l.vat_rate,
       'line_kind',case when l.line_kind='deposit' and l.tax_ron=0 then 'deposit'
         when l.line_kind='stock' then 'stock' else 'unclassified' end,
       'stock_item_id',case when l.line_kind='stock' and not i.archived then l.stock_item_id end,
       'quantity_base',case when l.line_kind='stock' and not i.archived
         then l.document_qty*l.base_qty_per_document_unit end,
       'recoverable_tax_amount',case when l.tax_ron=0 then 0 end) order by l.line_no)
     from bar_private.purchase_cost_evidence_lines l left join bar_private.stock_items i on i.id=l.stock_item_id where l.evidence_id=e.id))
   from bar_private.purchase_cost_evidence e join bar_private.suppliers s on s.id=e.supplier_id where e.id=p_id);
 end if;
 result:=bar_private.application_read(p_view,p_id,p_date,m);
 if p_view='stock' and result is not null then
   return (select coalesce(jsonb_agg(x.row order by x.position),'[]'::jsonb)
     from jsonb_array_elements(result) with ordinality x(row,position)
     where not coalesce((x.row->>'archived')::boolean,false));
 end if;
 if p_view='catalog' then
   result:=jsonb_set(result,'{products}',(select coalesce(jsonb_agg(x.row order by x.position),'[]'::jsonb)
     from jsonb_array_elements(result->'products') with ordinality x(row,position)
     where not coalesce((x.row->>'archived')::boolean,false)));
   result:=jsonb_set(result,'{recipes}',(select coalesce(jsonb_agg(x.row order by x.position),'[]'::jsonb)
     from jsonb_array_elements(result->'recipes') with ordinality x(row,position)
     join bar_private.products p on p.id=(x.row->>'product_id')::uuid where not p.archived));
 end if;
 if p_view='sales-report' and result is not null then
   return result||jsonb_build_object('source_media',(select media_type from bar_private.source_documents
     where id=(result->>'document_id')::uuid));
 end if;
 return result;
end $$;

commit;
