-- Draft-first promotion: never enable a POS catalogue or its recipes by importing it.
alter table bar_private.products drop constraint products_kind_check;
alter table bar_private.products add constraint products_kind_check check(kind in ('direct','prepared','combo','modifier','unclassified'));
alter table bar_private.products add constraint products_active_classified_check check(not active or kind<>'unclassified');
create table bar_private.catalog_source_material_links (
 source_system text not null, external_code text not null, archive_sha256 text not null,
 stock_item_id uuid not null references bar_private.stock_items,
 status text not null default 'draft' check(status in ('draft','approved')),
 confirmed_factor_to_base numeric(18,6) check(confirmed_factor_to_base>0),
 confirmed_by uuid references bar_private.members,
 confirmed_at timestamptz,
 primary key(source_system,external_code,archive_sha256),
 foreign key(source_system,external_code,archive_sha256) references bar_private.catalog_source_materials(source_system,external_code,archive_sha256),
 check(status<>'approved' or (confirmed_factor_to_base is not null and confirmed_by is not null and confirmed_at is not null))
);
alter table bar_private.catalog_source_material_links enable row level security;
revoke all on bar_private.catalog_source_material_links from public,anon,authenticated,service_role;

create function bar_private.seed_catalog_candidates(p_source text,p_sha text,p_excluded_product_groups text[],p_excluded_material_groups text[])
returns jsonb language plpgsql security invoker set search_path=pg_catalog as $$
declare n_categories integer; n_products integer; n_prices integer; n_aliases integer; n_materials integer; n_links integer; n_versions integer; n_lines integer;
begin
 if p_source is null or p_sha is null or p_excluded_product_groups is null or p_excluded_material_groups is null then raise exception 'Missing catalogue parameters'; end if;
 perform pg_advisory_xact_lock(1963,810);
 if not exists(select 1 from bar_private.catalog_source_products where source_system=p_source and archive_sha256=p_sha) then raise exception 'Source snapshot missing'; end if;
 if exists(select 1 from bar_private.catalog_source_products p left join bar_private.catalog_source_groups g on g.source_system=p.source_system and g.archive_sha256=p.archive_sha256 and g.external_code=p.external_category where p.source_system=p_source and p.archive_sha256=p_sha and g.external_code is null) then raise exception 'Source categories incomplete'; end if;
 insert into bar_private.categories(code,name,active)
 select p_source||':category:'||external_code,source_name,source_active and not(external_code=any(p_excluded_product_groups))
 from bar_private.catalog_source_groups where source_system=p_source and archive_sha256=p_sha on conflict(code) do nothing;
 get diagnostics n_categories=row_count;
 insert into bar_private.products(sku,name,category_id,active,kind)
 select p_source||':product:'||p.external_code,p.source_name,c.id,false,'unclassified'
 from bar_private.catalog_source_products p join bar_private.categories c on c.code=p_source||':category:'||p.external_category
 where p.source_system=p_source and p.archive_sha256=p_sha and p.source_group_active and not(p.external_category=any(p_excluded_product_groups))
 on conflict(sku) do nothing;
 get diagnostics n_products=row_count;
 insert into bar_private.pos_aliases(source_system,external_code,product_id)
 select p_source,s.external_code,p.id from bar_private.catalog_source_products s join bar_private.products p on p.sku=p_source||':product:'||s.external_code
 where s.source_system=p_source and s.archive_sha256=p_sha and s.source_group_active and not(s.external_category=any(p_excluded_product_groups))
 on conflict(source_system,external_code) do nothing;
 get diagnostics n_aliases=row_count;
 insert into bar_private.product_prices(product_id,price_kind,gross_ron,vat_rate,valid_from)
 select p.id,'snapshot:'||p_sha,s.gross_ron,s.vat_rate,s.imported_at
 from bar_private.catalog_source_products s join bar_private.products p on p.sku=p_source||':product:'||s.external_code
 where s.source_system=p_source and s.archive_sha256=p_sha and s.source_group_active and not(s.external_category=any(p_excluded_product_groups))
 and not exists(select 1 from bar_private.product_prices pp where pp.product_id=p.id and pp.price_kind='snapshot:'||p_sha);
 get diagnostics n_prices=row_count;
 -- Units are the Donau declared units; no inferred corrections or deduplication.
 insert into bar_private.stock_items(sku,name,dimension,base_unit,active)
 select p_source||':material:'||external_code,source_name,
 case when source_unit_code in ('1','5') then 'mass' when source_unit_code in ('3','4') then 'volume' else 'count' end,
 case when source_unit_code in ('1','5') then 'g' when source_unit_code in ('3','4') then 'ml' else 'pcs' end,false
 from bar_private.catalog_source_materials where source_system=p_source and archive_sha256=p_sha
 and p_source='donau' and source_unit_code in ('1','3','4','5','7') and not(external_category=any(p_excluded_material_groups))
 on conflict(sku) do nothing;
 get diagnostics n_materials=row_count;
 insert into bar_private.catalog_source_material_links(source_system,external_code,archive_sha256,stock_item_id)
 select p_source,m.external_code,p_sha,s.id from bar_private.catalog_source_materials m join bar_private.stock_items s on s.sku=p_source||':material:'||m.external_code
 where m.source_system=p_source and m.archive_sha256=p_sha and not(m.external_category=any(p_excluded_material_groups))
 on conflict(source_system,external_code,archive_sha256) do nothing;
 get diagnostics n_links=row_count;
 -- Preserve unverified source recipe candidates separately from V3; never publish them.
 insert into bar_private.recipe_versions(product_id,version_no,status,source_ref)
 select distinct p.id,1,'draft','unverified-pos:'||p_source||':'||p_sha
 from bar_private.catalog_source_recipe_lines r join bar_private.products p on p.sku=p_source||':product:'||r.external_product_code
 join bar_private.catalog_source_material_links ml on ml.source_system=r.source_system and ml.archive_sha256=r.archive_sha256 and ml.external_code=r.external_material_code
 where r.source_system=p_source and r.archive_sha256=p_sha and r.raw_quantity>0 and not p.active
 on conflict(product_id,version_no) do nothing;
 get diagnostics n_versions=row_count;
 insert into bar_private.recipe_lines(recipe_id,stock_item_id,quantity_base)
 select rv.id,ml.stock_item_id,sum(r.raw_quantity*case when m.source_unit_code in ('1','3') then 1000 else 1 end)
 from bar_private.catalog_source_recipe_lines r
 join bar_private.products p on p.sku=p_source||':product:'||r.external_product_code
 join bar_private.recipe_versions rv on rv.product_id=p.id and rv.version_no=1 and rv.status='draft' and rv.source_ref='unverified-pos:'||p_source||':'||p_sha
 join bar_private.catalog_source_materials m on m.source_system=r.source_system and m.archive_sha256=r.archive_sha256 and m.external_code=r.external_material_code
 join bar_private.catalog_source_material_links ml on ml.source_system=m.source_system and ml.archive_sha256=m.archive_sha256 and ml.external_code=m.external_code
 where r.source_system=p_source and r.archive_sha256=p_sha and r.raw_quantity>0 and not p.active
 group by rv.id,ml.stock_item_id on conflict(recipe_id,stock_item_id) do nothing;
 get diagnostics n_lines=row_count;
 return jsonb_build_object('categories',n_categories,'products',n_products,'prices',n_prices,'aliases',n_aliases,'stock_candidates',n_materials,'material_links',n_links,'draft_recipes',n_versions,'draft_lines',n_lines);
end $$;
revoke all on function bar_private.seed_catalog_candidates(text,text,text[],text[]) from public,anon,authenticated,service_role;

create view bar_private.catalog_source_review with (security_invoker=true) as
select p.source_system,p.archive_sha256,p.external_code,p.source_name,p.external_category,
 count(r.external_line_code) as source_recipe_lines,
 count(r.external_line_code) filter(where r.raw_quantity<=0) as nonpositive_lines,
 count(r.external_line_code) filter(where not m.source_active) as inactive_material_lines,
 count(r.external_line_code) filter(where r.raw_quantity>0 and ((m.source_unit_code in ('4','5') and r.raw_quantity<1) or (m.source_unit_code='7' and r.raw_quantity<>trunc(r.raw_quantity)))) as potential_unit_issues,
 count(r.external_line_code) filter(where ml.status is distinct from 'approved') as unconfirmed_material_lines
from bar_private.catalog_source_products p
left join bar_private.catalog_source_recipe_lines r on r.source_system=p.source_system and r.archive_sha256=p.archive_sha256 and r.external_product_code=p.external_code
left join bar_private.catalog_source_materials m on m.source_system=r.source_system and m.archive_sha256=r.archive_sha256 and m.external_code=r.external_material_code
left join bar_private.catalog_source_material_links ml on ml.source_system=m.source_system and ml.archive_sha256=m.archive_sha256 and ml.external_code=m.external_code
group by p.source_system,p.archive_sha256,p.external_code,p.source_name,p.external_category;
revoke all on bar_private.catalog_source_review from public,anon,authenticated,service_role;
comment on function bar_private.seed_catalog_candidates(text,text,text[],text[]) is 'One-time private draft seed for a verified archive. Source values are not operational prices or approved recipes. Do not expose directly.';
