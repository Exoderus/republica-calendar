-- Cost evidence independent of operational receipt and user enrollment.
create table bar_private.purchase_cost_evidence (
 id uuid primary key default gen_random_uuid(),
 supplier_id uuid not null references bar_private.suppliers,
 invoice_number text not null, invoice_date date not null, due_date date,
 source_ref text not null, source_sha256 text check(source_sha256 ~ '^[0-9a-f]{64}$'),
 net_total numeric(14,2) not null,tax_total numeric(14,2) not null,gross_total numeric(14,2) not null,
 status text not null default 'review' check(status in ('review','verified','rejected')),
 created_at timestamptz not null default now(),
 unique(supplier_id,invoice_number,invoice_date),
 check(net_total+tax_total=gross_total)
);
create table bar_private.purchase_cost_evidence_lines (
 id uuid primary key default gen_random_uuid(),
 evidence_id uuid not null references bar_private.purchase_cost_evidence,
 line_no integer not null check(line_no>0),
 description text not null, supplier_code text,
 document_unit text not null, document_qty numeric(18,6) not null check(document_qty>0),
 unit_net_ron numeric(18,6) not null check(unit_net_ron>=0),
 net_ron numeric(14,2) not null,tax_ron numeric(14,2) not null,vat_rate numeric(5,2) not null check(vat_rate between 0 and 100),
 line_kind text not null check(line_kind in ('stock','deposit','expense')),
 stock_item_id uuid references bar_private.stock_items,
 base_qty_per_document_unit numeric(18,6) check(base_qty_per_document_unit>0),
 mapping_state text not null default 'unmapped' check(mapping_state in ('unmapped','candidate','approved','not_applicable')),
 mapping_note text,
 unique(evidence_id,line_no),
 check(mapping_state not in ('candidate','approved') or (stock_item_id is not null and base_qty_per_document_unit is not null)),
 check(line_kind='stock' or (stock_item_id is null and base_qty_per_document_unit is null and mapping_state='not_applicable'))
);
alter table bar_private.purchase_cost_evidence enable row level security;
alter table bar_private.purchase_cost_evidence_lines enable row level security;
revoke all on bar_private.purchase_cost_evidence,bar_private.purchase_cost_evidence_lines from public,anon,authenticated,service_role;
create view bar_private.purchase_cost_observations with (security_invoker=true) as
select e.id as evidence_id,e.invoice_date,e.supplier_id,l.id as line_id,l.description,l.stock_item_id,l.mapping_state,e.status,
 l.document_qty*l.base_qty_per_document_unit as quantity_base,
 l.net_ron/nullif(l.document_qty*l.base_qty_per_document_unit,0) as net_cost_per_base,
 l.tax_ron/nullif(l.document_qty*l.base_qty_per_document_unit,0) as tax_per_base
from bar_private.purchase_cost_evidence e join bar_private.purchase_cost_evidence_lines l on l.evidence_id=e.id
where l.line_kind='stock' and e.status<>'rejected' and l.stock_item_id is not null;
revoke all on bar_private.purchase_cost_observations from public,anon,authenticated,service_role;
comment on table bar_private.purchase_cost_evidence is 'Nonposting extraction evidence; not an approved invoice, payable, physical receipt, or opening balance. Review and original document archival required before promotion.';
