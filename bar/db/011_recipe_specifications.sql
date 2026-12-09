-- Authoritative recipe specifications are kept separately from operational versions.
create table bar_private.recipe_specifications (
 id uuid primary key default gen_random_uuid(),
 source_document_sha256 text not null check(source_document_sha256 ~ '^[0-9a-f]{64}$'),
 source_key text not null, source_date date not null, source_page integer not null check(source_page>0),
 source_name text not null, product_id uuid references bar_private.products,
 kind text not null check(kind in ('portion','batch','modifier','combo','service_rule')),
 yield_quantity numeric(18,6) check(yield_quantity>0),
 yield_unit text,
 notes text not null default '',
 status text not null default 'draft' check(status in ('draft','approved','rejected')),
 reviewed_by uuid references bar_private.members, reviewed_at timestamptz,
 unique(source_document_sha256,source_key),
 check((yield_quantity is null)=(yield_unit is null)),
 check(status='draft' or (reviewed_by is not null and reviewed_at is not null))
);
create table bar_private.recipe_spec_components (
 id uuid primary key default gen_random_uuid(),
 specification_id uuid not null references bar_private.recipe_specifications,
 line_no integer not null check(line_no>0),
 ingredient_name text not null,
 quantity numeric(18,6) check(quantity>0), unit text,
 kind text not null check(kind in ('ingredient','garnish','substitution','prepared_component','combined','utility','service_note')),
 stock_item_id uuid references bar_private.stock_items,
 mapping_state text not null default 'unmapped' check(mapping_state in ('unmapped','candidate','approved','not_stocked')),
 notes text not null default '',
 unique(specification_id,line_no),
 check((quantity is null)=(unit is null)),
 check(mapping_state not in ('candidate','approved') or stock_item_id is not null),
 check(mapping_state<>'not_stocked' or stock_item_id is null)
);
alter table bar_private.recipe_specifications enable row level security;
alter table bar_private.recipe_spec_components enable row level security;
revoke all on bar_private.recipe_specifications,bar_private.recipe_spec_components from public,anon,authenticated,service_role;
create view bar_private.recipe_spec_review with (security_invoker=true) as
select s.id,s.source_name,s.source_page,s.kind,s.status,s.product_id,
 count(c.id) as components,
 count(c.id) filter(where c.mapping_state='unmapped') as unmapped_components,
 count(c.id) filter(where c.mapping_state='candidate') as candidate_components,
 count(c.id) filter(where c.kind in ('substitution','combined','prepared_component') or c.quantity is null) as special_handling_components
from bar_private.recipe_specifications s left join bar_private.recipe_spec_components c on c.specification_id=s.id
group by s.id,s.source_name,s.source_page,s.kind,s.status,s.product_id;
revoke all on bar_private.recipe_spec_review from public,anon,authenticated,service_role;
comment on table bar_private.recipe_specifications is 'Source-faithful recipe specifications, including unresolved products, yield, substitutions and garnishes. Not operational recipe publication.';
