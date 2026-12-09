-- Preserve original group, material and recipe evidence without activating unreviewed recipes.
create table bar_private.catalog_source_groups (
 source_system text not null, external_code text not null, source_name text not null, source_active boolean not null,
 archive_sha256 text not null check(archive_sha256 ~ '^[0-9a-f]{64}$'),
 imported_at timestamptz not null default now(), primary key(source_system,external_code,archive_sha256)
);
create table bar_private.catalog_source_materials (
 source_system text not null, external_code text not null, external_category text not null,
 source_name text not null, source_unit_code text not null, source_active boolean not null,
 archive_sha256 text not null check(archive_sha256 ~ '^[0-9a-f]{64}$'),
 imported_at timestamptz not null default now(), primary key(source_system,external_code,archive_sha256)
);
create table bar_private.catalog_source_recipe_lines (
 source_system text not null, external_line_code text not null, external_product_code text not null,
 external_material_code text not null, raw_quantity numeric(18,6) not null,
 archive_sha256 text not null check(archive_sha256 ~ '^[0-9a-f]{64}$'),
 imported_at timestamptz not null default now(), primary key(source_system,external_line_code,archive_sha256),
 foreign key(source_system,external_product_code,archive_sha256) references bar_private.catalog_source_products(source_system,external_code,archive_sha256),
 foreign key(source_system,external_material_code,archive_sha256) references bar_private.catalog_source_materials(source_system,external_code,archive_sha256)
);
do $$ declare t text; begin
 foreach t in array array['catalog_source_groups','catalog_source_materials','catalog_source_recipe_lines'] loop
 execute format('alter table bar_private.%I enable row level security',t);
 end loop;
end $$;
revoke all on bar_private.catalog_source_groups,bar_private.catalog_source_materials,bar_private.catalog_source_recipe_lines from public,anon,authenticated,service_role;
comment on table bar_private.catalog_source_recipe_lines is 'Raw historical POS quantities, intentionally preserves zeros and possible unit mismatches. Never use as published recipes without reconciliation.';
