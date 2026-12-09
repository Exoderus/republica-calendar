create table bar_private.catalog_source_products (
 source_system text not null,
 external_code text not null,
 external_category text not null,
 source_name text not null,
 gross_ron numeric(14,2) not null check(gross_ron>=0),
 vat_rate numeric(5,2) not null check(vat_rate between 0 and 100),
 source_group_active boolean not null,
 archive_sha256 text not null check(archive_sha256 ~ '^[0-9a-f]{64}$'),
 imported_at timestamptz not null default now(),
 primary key(source_system,external_code,archive_sha256)
);
alter table bar_private.catalog_source_products enable row level security;
revoke all on bar_private.catalog_source_products from public,anon,authenticated,service_role;
comment on table bar_private.catalog_source_products is 'Private snapshot of source catalogue; prices are observed snapshot values, not historical transaction prices. No operational activation until reconciled.';
