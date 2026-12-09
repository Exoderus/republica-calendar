-- Independent purchasing and manual import foundation. No supplier data is seeded.
create table bar_private.suppliers (
 id uuid primary key default gen_random_uuid(),
 legal_name text not null check(length(btrim(legal_name))>0),
 country_code char(2) not null default 'RO',
 tax_id_normalized text not null check(length(btrim(tax_id_normalized))>0),
 active boolean not null default true,
 unique(country_code,tax_id_normalized)
);
create table bar_private.source_documents (
 id uuid primary key default gen_random_uuid(),
 sha256 text not null unique check(sha256 ~ '^[0-9a-f]{64}$'),
 private_object_ref text not null,
 media_type text not null,
 uploaded_by uuid not null references bar_private.members,
 uploaded_at timestamptz not null default now()
);
create table bar_private.purchase_invoices (
 id uuid primary key default gen_random_uuid(),
 supplier_id uuid not null references bar_private.suppliers,
 document_id uuid not null references bar_private.source_documents,
 invoice_number text not null check(length(btrim(invoice_number))>0),
 invoice_date date not null, due_date date,
 currency char(3) not null default 'RON' check(currency='RON'),
 net_total numeric(14,2) not null,
 tax_total numeric(14,2) not null,
 gross_total numeric(14,2) not null,
 status text not null default 'draft' check(status in ('draft','validated','void')),
 validated_by uuid references bar_private.members,
 validated_at timestamptz,
 unique(supplier_id,invoice_number,invoice_date),
 check(gross_total=net_total+tax_total),
 check(status<>'validated' or (validated_by is not null and validated_at is not null))
);
create table bar_private.purchase_invoice_lines (
 id uuid primary key default gen_random_uuid(),
 invoice_id uuid not null references bar_private.purchase_invoices,
 line_no integer not null check(line_no>0),
 description text not null,
 stock_item_id uuid references bar_private.stock_items,
 quantity_document numeric(18,6) not null check(quantity_document<>0),
 unit_document text not null,
 quantity_base numeric(18,6),
 net_amount numeric(14,2) not null,
 tax_amount numeric(14,2) not null,
 vat_rate numeric(5,2) check(vat_rate between 0 and 100),
 recoverable_tax_amount numeric(14,2),
 check(quantity_base is null or (stock_item_id is not null and quantity_base*quantity_document>0)),
 unique(invoice_id,line_no)
);
create table bar_private.supplier_item_aliases (
 id uuid primary key default gen_random_uuid(),
 supplier_id uuid not null references bar_private.suppliers,
 external_key text not null,
 stock_item_id uuid not null references bar_private.stock_items,
 quantity_base_per_unit numeric(18,6) not null check(quantity_base_per_unit>0),
 unique(supplier_id,external_key)
);
create table bar_private.receipts (
 id uuid primary key default gen_random_uuid(),
 invoice_id uuid not null references bar_private.purchase_invoices,
 received_at timestamptz not null,
 status text not null default 'draft' check(status in ('draft','posted','void')),
 confirmed_by uuid references bar_private.members,
 confirmed_at timestamptz,
 check(status<>'posted' or (confirmed_by is not null and confirmed_at is not null))
);
create table bar_private.receipt_lines (
 id uuid primary key default gen_random_uuid(),
 receipt_id uuid not null references bar_private.receipts,
 invoice_line_id uuid not null references bar_private.purchase_invoice_lines,
 quantity_base numeric(18,6) not null check(quantity_base>0),
 inventory_cost_ron numeric(14,2) not null check(inventory_cost_ron>=0),
 unique(receipt_id,invoice_line_id)
);
create table bar_private.sales_imports (
 id uuid primary key default gen_random_uuid(),
 document_id uuid not null references bar_private.source_documents,
 provider text not null check(length(btrim(provider))>0),
 period_start date not null,
 period_end date not null check(period_end>=period_start),
 scope_key text not null,
 granularity text not null check(granularity in ('daily_product','daily_total','transaction_line')),
 status text not null default 'draft' check(status in ('draft','review','validated','rejected','superseded')),
 uploaded_by uuid not null references bar_private.members,
 created_at timestamptz not null default now(),
 unique(document_id,provider,scope_key,granularity)
);
create table bar_private.sales_import_rows (
 id uuid primary key default gen_random_uuid(),
 import_id uuid not null references bar_private.sales_imports,
 row_no integer not null check(row_no>0),
 business_day date not null,
 external_product_code text,
 product_id uuid references bar_private.products,
 quantity numeric(18,6),
 gross_ron numeric(14,2) not null,
 vat_ron numeric(14,2),
 discount_ron numeric(14,2),
 classification text not null default 'unresolved' check(classification in ('commercial','protocol','staff','tip','void','refund','unresolved')),
 external_line_key text,
 unique(import_id,row_no)
);
create table bar_private.sales_day_coverage (
 business_day date not null,
 scope_key text not null,
 import_id uuid not null references bar_private.sales_imports,
 approved_by uuid not null references bar_private.members,
 approved_at timestamptz not null default now(),
 primary key(business_day,scope_key)
);
do $$ declare t text; begin
 foreach t in array array['suppliers','source_documents','purchase_invoices','purchase_invoice_lines','supplier_item_aliases','receipts','receipt_lines','sales_imports','sales_import_rows','sales_day_coverage'] loop
 execute format('alter table bar_private.%I enable row level security',t);
 end loop;
end $$;
revoke all on all tables in schema bar_private from public,anon,authenticated,service_role;
comment on table bar_private.sales_day_coverage is 'One approved report per business day and canonical coverage scope; backend must reject overlapping scopes and replace atomically, not append totals.';
comment on table bar_private.receipts is 'Draft foundation only: posting transaction, quantity reconciliation, inventory ledger and audit must be implemented before enabling writes.';
