-- Conservative daily-report posting. No API grants. One consolidated Bar scope.
create function bar_private.post_sales_day(p_import uuid,p_day date,p_actor uuid) returns integer
language plpgsql security invoker set search_path=pg_catalog as $$
declare h bar_private.sales_imports%rowtype; a record; t0 timestamptz; t1 timestamptz; q numeric; v numeric; cost numeric; n integer:=0;
begin
 perform 1 from bar_private.members where id=p_actor and active and role in ('admin','finance') for share;
 if not found then raise exception 'Unauthorized actor'; end if;
 perform pg_advisory_xact_lock(1963, 701);
 select * into h from bar_private.sales_imports where id=p_import for update;
 if not found then raise exception 'Import missing'; end if;
 if h.status<>'validated' or h.granularity<>'daily_product' or h.scope_key<>'bar_all' or p_day not between h.period_start and h.period_end then raise exception 'Requires validated consolidated daily product report'; end if;
 if p_day >= (clock_timestamp() at time zone 'Europe/Bucharest')::date then raise exception 'Only closed business days'; end if;
 if not exists(select 1 from bar_private.sales_day_coverage where business_day=p_day and scope_key='bar_all' and import_id=p_import) then raise exception 'Report day not approved'; end if;
 if exists(select 1 from bar_private.stock_movements m join bar_private.sales_import_rows s on s.id=m.sales_row_id where s.business_day=p_day) then raise exception 'Day already posted; correction workflow required'; end if;
 t0:=p_day::timestamp at time zone 'Europe/Bucharest';
 t1:=(p_day+1)::timestamp at time zone 'Europe/Bucharest';
 if not exists(select 1 from bar_private.sales_import_rows where import_id=p_import and business_day=p_day) then raise exception 'Empty report'; end if;
 if exists(select 1 from bar_private.sales_import_rows where import_id=p_import and business_day=p_day and (classification in ('unresolved','refund') or (classification in ('commercial','protocol','staff') and (product_id is null or quantity is null or quantity<=0)))) then raise exception 'Unresolved or unsupported sales row'; end if;
 if exists(select 1 from bar_private.sales_import_rows s where s.import_id=p_import and s.business_day=p_day and s.classification in ('commercial','protocol','staff') and not exists(select 1 from bar_private.recipe_versions r where r.product_id=s.product_id and r.status='published' and r.valid_from<=t0 and (r.valid_until is null or r.valid_until>=t1) and exists(select 1 from bar_private.recipe_lines l where l.recipe_id=r.id))) then raise exception 'Missing full-day recipe'; end if;
 perform si.id from bar_private.stock_items si where si.id in (select l.stock_item_id from bar_private.sales_import_rows s join bar_private.recipe_versions r on r.product_id=s.product_id and r.status='published' and r.valid_from<=t0 and (r.valid_until is null or r.valid_until>=t1) join bar_private.recipe_lines l on l.recipe_id=r.id where s.import_id=p_import and s.business_day=p_day and s.classification in ('commercial','protocol','staff')) order by si.id for update;
 for a in select s.id as row_id,s.classification,r.id as recipe_id,l.stock_item_id,round(s.quantity*l.quantity_base,6) as consumed
 from bar_private.sales_import_rows s join bar_private.recipe_versions r on r.product_id=s.product_id and r.status='published' and r.valid_from<=t0 and (r.valid_until is null or r.valid_until>=t1)
 join bar_private.recipe_lines l on l.recipe_id=r.id where s.import_id=p_import and s.business_day=p_day and s.classification in ('commercial','protocol','staff') order by l.stock_item_id,s.id
 loop
 -- Daily aggregate does not establish intra-day ordering. Reject competing movements rather than invent costs.
 if exists(select 1 from bar_private.stock_movements m where m.stock_item_id=a.stock_item_id and m.effective_at>=t0 and not (m.effective_at=t1-interval '1 microsecond' and m.sales_row_id in (select id from bar_private.sales_import_rows where import_id=p_import and business_day=p_day))) then raise exception 'Intraday or later stock movement requires valuation replay'; end if;
 select sum(quantity_delta),case when count(*)=count(value_delta_ron) then sum(value_delta_ron) else null end into q,v from bar_private.stock_movements where stock_item_id=a.stock_item_id;
 if q is null or v is null or q<a.consumed or a.consumed<=0 or v<0 then raise exception 'Insufficient or unvalued stock'; end if;
 cost:=case when q=a.consumed then v else round(v*a.consumed/q,6) end;
 insert into bar_private.stock_movements(stock_item_id,effective_at,movement_type,quantity_delta,value_delta_ron,source_key,sales_row_id,recipe_id,actor_id,reason)
 values(a.stock_item_id,t1-interval '1 microsecond',case when a.classification='commercial' then 'sale' else a.classification end,-a.consumed,-cost,'sale:'||a.row_id||':'||a.stock_item_id,a.row_id,a.recipe_id,p_actor,'Approved daily product report');
 n:=n+1;
 end loop;
 insert into bar_private.audit_log(member_id,action,entity_type,entity_id,details) values(p_actor,'sales.day.post','sales_import',p_import::text,jsonb_build_object('day',p_day,'movements',n));
 return n;
end $$;
revoke all on function bar_private.post_sales_day(uuid,date,uuid) from public,anon,authenticated,service_role;
comment on function bar_private.post_sales_day(uuid,date,uuid) is 'Internal restricted pilot; no grants. Requires consolidated validated report. Blocks refunds, unknown recipes/costs, negative stock and intraday/later movements. Trusted actor binding, report immutability, complete-day approval, correction/revaluation and integration tests required before operational use.';
