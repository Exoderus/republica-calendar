-- Closed-day manual reports, deduplication, corrections and replayable consumption.
alter table bar_private.sales_imports add column revision_no integer not null default 1 check(revision_no>0);
alter table bar_private.sales_imports add column supersedes_import_id uuid references bar_private.sales_imports;
alter table bar_private.sales_imports add column validated_by uuid references bar_private.members;
alter table bar_private.sales_imports add column validated_at timestamptz;
alter table bar_private.sales_imports drop constraint sales_imports_document_id_provider_scope_key_granularity_key;
alter table bar_private.sales_imports add constraint sales_imports_document_revision_uq unique(document_id,provider,scope_key,granularity,revision_no);
alter table bar_private.sales_imports add constraint sales_imports_validated_actor_check check(status<>'validated' or (validated_by is not null and validated_at is not null));
alter table bar_private.sales_import_rows drop constraint sales_import_rows_classification_check;
alter table bar_private.sales_import_rows add constraint sales_import_rows_classification_check check(classification in ('commercial','protocol','staff','tip','void','refund','deposit','deposit_refund','unresolved'));
alter table bar_private.sales_import_rows add column stock_effect text not null default 'review' check(stock_effect in ('consume','none','review'));
alter table bar_private.sales_import_rows add column stock_effect_reason text;
alter table bar_private.sales_import_rows add column consumption_day date;
create table bar_private.sales_import_days (
 import_id uuid not null references bar_private.sales_imports,
 business_day date not null, declared_zero boolean not null default false,
 commercial_gross_control_ron numeric(14,2), commercial_vat_control_ron numeric(14,2),
 control_note text, primary key(import_id,business_day)
);
create table bar_private.sales_day_postings (
 id uuid primary key default gen_random_uuid(),
 import_id uuid not null references bar_private.sales_imports,
 business_day date not null, scope_key text not null,
 movement_count integer not null check(movement_count>=0),
 posted_by uuid not null references bar_private.members,
 posted_at timestamptz not null default clock_timestamp(),
 unique(import_id,business_day,scope_key)
);
create table bar_private.sales_day_posting_reversals (
 posting_id uuid primary key references bar_private.sales_day_postings,
 replacement_import_id uuid not null references bar_private.sales_imports,
 reason text not null check(length(btrim(reason))>0),
 movement_count integer not null check(movement_count>=0),
 reversed_by uuid not null references bar_private.members,
 reversed_at timestamptz not null default clock_timestamp()
);
create table bar_private.sales_coverage_history (
 id uuid primary key default gen_random_uuid(), business_day date not null, scope_key text not null,
 previous_import_id uuid not null references bar_private.sales_imports,
 replacement_import_id uuid not null references bar_private.sales_imports,
 previous_approved_by uuid not null references bar_private.members,
 previous_approved_at timestamptz not null,
 replaced_by uuid not null references bar_private.members,
 replaced_at timestamptz not null default clock_timestamp(),
 reason text not null check(length(btrim(reason))>0),
 check(previous_import_id<>replacement_import_id)
);
do $$ declare t text; begin
 foreach t in array array['sales_import_days','sales_day_postings','sales_day_posting_reversals','sales_coverage_history'] loop
 execute format('alter table bar_private.%I enable row level security',t);
 end loop;
 foreach t in array array['sales_day_postings','sales_day_posting_reversals','sales_coverage_history'] loop
 execute format('create trigger immutable_history before update or delete on bar_private.%I for each row execute function bar_private.prevent_stock_mutation()',t);
 execute format('create trigger no_truncate_history before truncate on bar_private.%I for each statement execute function bar_private.prevent_stock_mutation()',t);
 end loop;
end $$;
revoke all on bar_private.sales_import_days,bar_private.sales_day_postings,bar_private.sales_day_posting_reversals,bar_private.sales_coverage_history from public,anon,authenticated,service_role;

create function bar_private.guard_sales_import() returns trigger
language plpgsql security invoker set search_path=pg_catalog as $$
begin
 if old.status not in ('draft','review') then raise exception 'Approved or closed import is immutable; create revision'; end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
create trigger sales_imports_guard before update or delete on bar_private.sales_imports for each row execute function bar_private.guard_sales_import();
create function bar_private.guard_sales_import_child() returns trigger
language plpgsql security invoker set search_path=pg_catalog as $$
declare iid uuid; s text;
begin
 if tg_op='UPDATE' and new.import_id<>old.import_id then raise exception 'Cannot move import row'; end if;
 if tg_op='DELETE' then iid:=old.import_id; else iid:=new.import_id; end if;
 select status into s from bar_private.sales_imports where id=iid for update;
 if s is null or s not in ('draft','review') then raise exception 'Only draft or review imports may be edited'; end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
create trigger sales_import_rows_guard before insert or update or delete on bar_private.sales_import_rows for each row execute function bar_private.guard_sales_import_child();
create trigger sales_import_days_guard before insert or update or delete on bar_private.sales_import_days for each row execute function bar_private.guard_sales_import_child();

create function bar_private.approve_sales_import(p_import uuid,p_actor uuid,p_replace_existing boolean,p_reason text) returns integer
language plpgsql security invoker set search_path=pg_catalog as $$
declare h bar_private.sales_imports%rowtype; d record; oldc bar_private.sales_day_coverage%rowtype; oldh bar_private.sales_imports%rowtype; post bar_private.sales_day_postings%rowtype; m record; gross numeric; tax numeric; missing_vat integer; nr integer; reversed_count integer; n integer:=0;
begin
 perform 1 from bar_private.members where id=p_actor and active and role in ('admin','finance') for share;
 if not found then raise exception 'Unauthorized actor'; end if;
 perform pg_advisory_xact_lock(1963,701);
 select * into h from bar_private.sales_imports where id=p_import for update;
 if not found then raise exception 'Import missing'; end if;
 if h.status='validated' then return 0; end if;
 if h.status not in ('draft','review') or h.scope_key<>'bar_all' or h.period_end>=(clock_timestamp() at time zone 'Europe/Bucharest')::date then raise exception 'Requires closed days and consolidated Bar scope'; end if;
 if h.revision_no>1 and not exists(select 1 from bar_private.sales_imports prev where prev.id=h.supersedes_import_id and prev.document_id=h.document_id and prev.provider=h.provider and prev.scope_key=h.scope_key and prev.granularity=h.granularity and prev.revision_no<h.revision_no) then raise exception 'Revision requires previous matching import'; end if;
 if (select count(*) from bar_private.sales_import_days where import_id=h.id)<>h.period_end-h.period_start+1
 or exists(select 1 from bar_private.sales_import_days where import_id=h.id and business_day not between h.period_start and h.period_end) then raise exception 'Every covered day must be explicitly declared, including zero days'; end if;
 if exists(select 1 from bar_private.sales_import_rows r where r.import_id=h.id and not exists(select 1 from bar_private.sales_import_days sd where sd.import_id=h.id and sd.business_day=r.business_day)) then raise exception 'Row outside declared report days'; end if;
 if exists(select 1 from bar_private.sales_import_rows r where r.import_id=h.id and (
 r.classification='unresolved' or
 (r.classification in ('commercial','tip','deposit') and r.gross_ron<0) or
 (r.classification in ('refund','deposit_refund') and r.gross_ron>0) or
 (r.classification in ('tip','void','deposit','deposit_refund') and r.stock_effect<>'none') or
 (r.classification='refund' and r.stock_effect='consume') or
 (r.stock_effect='consume' and (h.granularity='daily_total' or r.classification not in ('commercial','protocol','staff') or r.quantity is null or r.quantity<=0 or r.consumption_day is null or r.consumption_day>r.business_day or (r.classification='commercial' and r.consumption_day<>r.business_day))) or
 (r.stock_effect='consume' and r.consumption_day<>r.business_day and length(btrim(coalesce(r.stock_effect_reason,'')))=0) or
 (r.stock_effect='none' and r.classification in ('commercial','protocol','staff','refund') and length(btrim(coalesce(r.stock_effect_reason,'')))=0) or
 (r.stock_effect<>'consume' and r.consumption_day is not null) or
 (h.granularity='daily_total' and r.stock_effect<>'none')
 )) then raise exception 'Unresolved or inconsistent sales classification, sign, or stock treatment'; end if;
 if exists(select 1 from bar_private.sales_import_rows r join bar_private.pos_aliases a on a.source_system=h.provider and a.external_code=r.external_product_code where r.import_id=h.id and r.product_id is not null and r.product_id<>a.product_id) then raise exception 'Mapped product conflicts with registered POS alias'; end if;
 if exists(select external_line_key from bar_private.sales_import_rows where import_id=h.id and external_line_key is not null group by external_line_key having count(*)>1) then raise exception 'Duplicate external transaction line'; end if;
 for d in select * from bar_private.sales_import_days where import_id=h.id order by business_day
 loop
 select count(*),coalesce(sum(gross_ron) filter(where classification in ('commercial','refund')),0),coalesce(sum(vat_ron) filter(where classification in ('commercial','refund')),0),
 count(*) filter(where classification in ('commercial','refund') and vat_ron is null)
 into nr,gross,tax,missing_vat from bar_private.sales_import_rows where import_id=h.id and business_day=d.business_day;
 if (d.declared_zero and nr<>0) or (not d.declared_zero and nr=0) then raise exception 'Zero-sales declaration inconsistent'; end if;
 if d.commercial_gross_control_ron is not null and d.commercial_gross_control_ron<>gross then raise exception 'Gross sales control total mismatch'; end if;
 if d.commercial_vat_control_ron is not null and (missing_vat<>0 or d.commercial_vat_control_ron<>tax) then raise exception 'VAT control total mismatch'; end if;
 if d.commercial_gross_control_ron is null and length(btrim(coalesce(d.control_note,'')))=0 then raise exception 'Missing control total must be explicitly noted'; end if;
 select * into oldc from bar_private.sales_day_coverage where business_day=d.business_day and scope_key=h.scope_key for update;
 if found then
 if not coalesce(p_replace_existing,false) or length(btrim(coalesce(p_reason,'')))=0 then raise exception 'Day already approved; explicit replacement reason required'; end if;
 select * into oldh from bar_private.sales_imports where id=oldc.import_id;
 if oldh.granularity<>'daily_total' and h.granularity='daily_total' then raise exception 'Cannot replace detailed day with total-only report'; end if;
 select sp.* into post from bar_private.sales_day_postings sp where sp.import_id=oldc.import_id and sp.business_day=d.business_day and sp.scope_key=h.scope_key and not exists(select 1 from bar_private.sales_day_posting_reversals pr where pr.posting_id=sp.id);
 if found then
 reversed_count:=0;
 for m in select sm.* from bar_private.effective_stock_movements sm join bar_private.sales_import_rows sr on sr.id=sm.sales_row_id
 where sr.import_id=oldc.import_id and sr.business_day=d.business_day and sm.movement_type in ('sale','protocol','staff') order by sm.id
 loop
 insert into bar_private.stock_movements(stock_item_id,effective_at,movement_type,quantity_delta,value_delta_ron,source_key,reverses_id,actor_id,reason)
 values(m.stock_item_id,m.effective_at,'reversal',-m.quantity_delta,-m.value_delta_ron,'sales-reversal:'||m.id,m.id,p_actor,p_reason);
 reversed_count:=reversed_count+1;
 end loop;
 if reversed_count<>post.movement_count then raise exception 'Posting reversal count mismatch'; end if;
 insert into bar_private.sales_day_posting_reversals(posting_id,replacement_import_id,reason,movement_count,reversed_by) values(post.id,h.id,p_reason,reversed_count,p_actor);
 end if;
 insert into bar_private.sales_coverage_history(business_day,scope_key,previous_import_id,replacement_import_id,previous_approved_by,previous_approved_at,replaced_by,reason)
 values(d.business_day,h.scope_key,oldc.import_id,h.id,oldc.approved_by,oldc.approved_at,p_actor,p_reason);
 update bar_private.sales_day_coverage set import_id=h.id,approved_by=p_actor,approved_at=clock_timestamp() where business_day=d.business_day and scope_key=h.scope_key;
 else
 insert into bar_private.sales_day_coverage(business_day,scope_key,import_id,approved_by) values(d.business_day,h.scope_key,h.id,p_actor);
 end if;
 n:=n+1;
 end loop;
 update bar_private.sales_imports set status='validated',validated_by=p_actor,validated_at=clock_timestamp() where id=h.id;
 insert into bar_private.audit_log(member_id,action,entity_type,entity_id,details) values(p_actor,'sales.import.approve','sales_import',h.id::text,jsonb_build_object('days',n,'replacement_authorized',coalesce(p_replace_existing,false)));
 return n;
end $$;

create or replace function bar_private.post_sales_day(p_import uuid,p_day date,p_actor uuid) returns integer
language plpgsql security invoker set search_path=pg_catalog as $$
declare h bar_private.sales_imports%rowtype; existing_post uuid; a record; n integer:=0;
begin
 perform 1 from bar_private.members where id=p_actor and active and role in ('admin','finance') for share;
 if not found then raise exception 'Unauthorized actor'; end if;
 perform pg_advisory_xact_lock(1963,701);
 select * into h from bar_private.sales_imports where id=p_import for update;
 if not found or h.status<>'validated' or h.granularity not in ('daily_product','transaction_line') or h.scope_key<>'bar_all' or p_day is null or p_day not between h.period_start and h.period_end then raise exception 'Requires approved detailed consolidated report'; end if;
 if not exists(select 1 from bar_private.sales_day_coverage where business_day=p_day and scope_key='bar_all' and import_id=p_import) then raise exception 'Report day is not current approved coverage'; end if;
 select sp.import_id into existing_post from bar_private.sales_day_postings sp where sp.business_day=p_day and sp.scope_key='bar_all' and not exists(select 1 from bar_private.sales_day_posting_reversals pr where pr.posting_id=sp.id);
 if found then
 if existing_post=p_import then return 0; end if;
 raise exception 'Day already has active posting';
 end if;
 if exists(select 1 from bar_private.sales_import_rows where import_id=p_import and business_day=p_day and stock_effect='review') then raise exception 'Stock treatment unresolved'; end if;
 if exists(select 1 from bar_private.sales_import_rows s left join bar_private.products p on p.id=s.product_id where s.import_id=p_import and s.business_day=p_day and s.stock_effect='consume' and
 (p.id is null or not p.active or s.quantity is null or s.quantity<=0 or s.consumption_day is null or not exists(
 select 1 from bar_private.recipe_versions r where r.product_id=s.product_id and r.status='published'
 and r.valid_from<=s.consumption_day::timestamp at time zone 'Europe/Bucharest'
 and (r.valid_until is null or r.valid_until>=(s.consumption_day+1)::timestamp at time zone 'Europe/Bucharest')
 and exists(select 1 from bar_private.recipe_lines l where l.recipe_id=r.id)
 ))) then raise exception 'Unmapped product, inactive product or missing full-day published recipe'; end if;
 for a in select s.id as row_id,s.classification,s.consumption_day,r.id as recipe_id,l.stock_item_id,round(s.quantity*l.quantity_base,6) as consumed
 from bar_private.sales_import_rows s
 join bar_private.recipe_versions r on r.product_id=s.product_id and r.status='published'
 and r.valid_from<=s.consumption_day::timestamp at time zone 'Europe/Bucharest'
 and (r.valid_until is null or r.valid_until>=(s.consumption_day+1)::timestamp at time zone 'Europe/Bucharest')
 join bar_private.recipe_lines l on l.recipe_id=r.id
 where s.import_id=p_import and s.business_day=p_day and s.stock_effect='consume'
 order by l.stock_item_id,s.id
 loop
 if a.consumed<=0 or not exists(select 1 from bar_private.stock_items where id=a.stock_item_id and active) then raise exception 'Invalid consumption or inactive ingredient'; end if;
 if not exists(select 1 from bar_private.stock_openings o where o.stock_item_id=a.stock_item_id and o.effective_day<=a.consumption_day) then raise exception 'Consumption precedes verified opening inventory'; end if;
 insert into bar_private.stock_movements(stock_item_id,effective_at,movement_type,quantity_delta,value_delta_ron,source_key,sales_row_id,recipe_id,actor_id,reason)
 values(a.stock_item_id,((a.consumption_day+1)::timestamp at time zone 'Europe/Bucharest')-interval '1 microsecond',
 case when a.classification='commercial' then 'sale' else a.classification end,
 -a.consumed,null,'sale:'||a.row_id||':'||a.stock_item_id,a.row_id,a.recipe_id,p_actor,'Approved daily product report; valuation projected');
 n:=n+1;
 end loop;
 insert into bar_private.sales_day_postings(import_id,business_day,scope_key,movement_count,posted_by) values(h.id,p_day,h.scope_key,n,p_actor);
 insert into bar_private.audit_log(member_id,action,entity_type,entity_id,details) values(p_actor,'sales.day.post','sales_import',p_import::text,jsonb_build_object('day',p_day,'movements',n));
 return n;
end $$;
revoke all on function bar_private.guard_sales_import(),bar_private.guard_sales_import_child(),bar_private.approve_sales_import(uuid,uuid,boolean,text),bar_private.post_sales_day(uuid,date,uuid) from public,anon,authenticated,service_role;

create view bar_private.sales_daily_summary with (security_invoker=true) as
with revenue as (
 select c.business_day,c.scope_key,c.import_id,h.granularity,
 coalesce(sum(r.gross_ron) filter(where r.classification in ('commercial','refund')),0)::numeric as commercial_gross_ron,
 case when count(r.id) filter(where r.classification in ('commercial','refund') and r.vat_ron is null)>0 then null::numeric
 else coalesce(sum(r.vat_ron) filter(where r.classification in ('commercial','refund')),0)::numeric end as commercial_vat_ron,
 coalesce(sum(r.gross_ron) filter(where r.classification='protocol'),0)::numeric as protocol_nominal_ron,
 coalesce(sum(r.gross_ron) filter(where r.classification='staff'),0)::numeric as staff_nominal_ron,
 coalesce(sum(r.gross_ron) filter(where r.classification='tip'),0)::numeric as tips_ron,
 coalesce(sum(r.gross_ron) filter(where r.classification in ('deposit','deposit_refund')),0)::numeric as deposits_net_ron,
 d.commercial_gross_control_ron is not null as has_gross_control,
 count(r.id) filter(where r.stock_effect='review') as unresolved_stock_rows
 from bar_private.sales_day_coverage c join bar_private.sales_imports h on h.id=c.import_id
 join bar_private.sales_import_days d on d.import_id=c.import_id and d.business_day=c.business_day
 left join bar_private.sales_import_rows r on r.import_id=c.import_id and r.business_day=c.business_day
 where h.status='validated'
 group by c.business_day,c.scope_key,c.import_id,h.granularity,d.commercial_gross_control_ron
), costs as (
 select r.import_id,r.business_day,count(m.movement_id) filter(where m.movement_type='sale' and m.cost_ron is null) as unvalued_sales,
 coalesce(sum(m.cost_ron) filter(where m.movement_type='sale'),0)::numeric as sale_cost
 from bar_private.sales_import_rows r join bar_private.stock_movement_daily_cost m on m.sales_row_id=r.id
 group by r.import_id,r.business_day
)
select rv.*,(rv.commercial_gross_ron-rv.commercial_vat_ron)::numeric as commercial_net_ron,
 sp.id is not null as stock_posted,
 case when sp.id is null or coalesce(co.unvalued_sales,0)>0 then null::numeric else coalesce(co.sale_cost,0)::numeric end as cogs_ron,
 case when sp.id is null or coalesce(co.unvalued_sales,0)>0 or rv.commercial_vat_ron is null then null::numeric
 else (rv.commercial_gross_ron-rv.commercial_vat_ron-coalesce(co.sale_cost,0))::numeric end as gross_margin_ron
from revenue rv
left join bar_private.sales_day_postings sp on sp.import_id=rv.import_id and sp.business_day=rv.business_day and sp.scope_key=rv.scope_key
 and not exists(select 1 from bar_private.sales_day_posting_reversals pr where pr.posting_id=sp.id)
left join costs co on co.import_id=rv.import_id and co.business_day=rv.business_day;
revoke all on bar_private.sales_daily_summary from public,anon,authenticated,service_role;
comment on view bar_private.sales_daily_summary is 'Current approved days only; tips/deposits/protocol separate. COGS and margin remain null until complete consumption posting and known costs.';
