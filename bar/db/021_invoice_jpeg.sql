begin;

create or replace function bar_private.application_invoice_save(p jsonb,m uuid) returns uuid
language plpgsql security invoker set search_path=pg_catalog as $$
declare doc uuid; supplier uuid; invoice uuid; cui text; media text:=coalesce(p->>'media_type','application/pdf');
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
   if media not in ('application/pdf','image/jpeg') then
     raise exception 'Alege o factură PDF sau JPG'; end if;
   doc:=bar_private.archive_upload(media,p->>'file',m);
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

commit;
