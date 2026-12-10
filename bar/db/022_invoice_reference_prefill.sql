begin;

create or replace function public.bar_read(p_view text,p_id uuid default null,p_date date default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare m bar_private.members;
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
       'line_kind',case when l.line_kind='deposit' and l.tax_ron=0 then 'deposit' else 'unclassified' end,
       'recoverable_tax_amount',case when l.tax_ron=0 then 0 end) order by l.line_no)
     from bar_private.purchase_cost_evidence_lines l where l.evidence_id=e.id))
   from bar_private.purchase_cost_evidence e join bar_private.suppliers s on s.id=e.supplier_id where e.id=p_id);
 end if;
 return bar_private.application_read(p_view,p_id,p_date,m);
end $$;

commit;
