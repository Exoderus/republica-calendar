-- Daily managerial weighted-average projection, recomputed from immutable quantity events.
-- Receipts on a business day are included before that day's aggregate outflows.
alter table bar_private.stock_counts add column count_kind text not null default 'adjustment' check(count_kind in ('opening','adjustment'));
alter table bar_private.stock_counts add column effective_day date;
alter table bar_private.stock_count_lines add column opening_value_ron numeric(18,6) check(opening_value_ron>=0);
alter table bar_private.stock_count_lines add column opening_cost_evidence text;
create table bar_private.stock_openings (
 stock_item_id uuid primary key references bar_private.stock_items,
 count_line_id uuid not null unique references bar_private.stock_count_lines,
 effective_day date not null, counted_at timestamptz not null,
 quantity numeric(18,6) not null check(quantity>=0),
 inventory_value_ron numeric(18,6) check(inventory_value_ron>=0),
 cost_evidence text, confirmed_by uuid not null references bar_private.members,
 confirmed_at timestamptz not null default now(),
 check(quantity>0 or inventory_value_ron is not distinct from 0),
 check(quantity=0 or inventory_value_ron is null or length(btrim(coalesce(cost_evidence,'')))>0)
);
alter table bar_private.stock_openings enable row level security;
revoke all on bar_private.stock_openings from public,anon,authenticated,service_role;
create trigger stock_openings_immutable before update or delete on bar_private.stock_openings
for each row execute function bar_private.prevent_stock_mutation();
create trigger stock_openings_no_truncate before truncate on bar_private.stock_openings
for each statement execute function bar_private.prevent_stock_mutation();
create function bar_private.guard_stock_count() returns trigger
language plpgsql security invoker set search_path=pg_catalog as $$
begin
 if old.status<>'draft' then raise exception 'Confirmed or void count cannot be edited'; end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
create trigger stock_counts_guard before update or delete on bar_private.stock_counts
for each row execute function bar_private.guard_stock_count();
create function bar_private.guard_stock_count_line() returns trigger
language plpgsql security invoker set search_path=pg_catalog as $$
declare cid uuid; s text;
begin
 if tg_op='UPDATE' and new.count_id<>old.count_id then raise exception 'Cannot move count line'; end if;
 if tg_op='DELETE' then cid:=old.count_id; else cid:=new.count_id; end if;
 select status into s from bar_private.stock_counts where id=cid for update;
 if s is distinct from 'draft' then raise exception 'Only draft count lines can be edited'; end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
create trigger stock_count_lines_guard before insert or update or delete on bar_private.stock_count_lines
for each row execute function bar_private.guard_stock_count_line();
revoke all on function bar_private.guard_stock_count(),bar_private.guard_stock_count_line() from public,anon,authenticated,service_role;

create function bar_private.post_opening_count(p_count uuid,p_day date,p_actor uuid) returns integer
language plpgsql security invoker set search_path=pg_catalog as $$
declare c bar_private.stock_counts%rowtype; l record; n integer:=0; v numeric;
begin
 perform 1 from bar_private.members where id=p_actor and active and role in ('admin','finance') for share;
 if not found then raise exception 'Unauthorized actor'; end if;
 perform pg_advisory_xact_lock(1963,701);
 select * into c from bar_private.stock_counts where id=p_count for update;
 if not found or c.count_kind<>'opening' then raise exception 'Opening count required'; end if;
 if c.status='confirmed' then return 0; end if;
 if c.status<>'draft' or p_day is null or c.counted_at>clock_timestamp() or p_day>(clock_timestamp() at time zone 'Europe/Bucharest')::date
 or p_day not between (c.counted_at at time zone 'Europe/Bucharest')::date and (c.counted_at at time zone 'Europe/Bucharest')::date+1 then raise exception 'Invalid opening baseline date'; end if;
 if not exists(select 1 from bar_private.stock_count_lines where count_id=c.id) then raise exception 'Empty count'; end if;
 perform s.id from bar_private.stock_items s where s.id in (select stock_item_id from bar_private.stock_count_lines where count_id=c.id) order by s.id for update;
 for l in select cl.*,s.active from bar_private.stock_count_lines cl join bar_private.stock_items s on s.id=cl.stock_item_id where cl.count_id=c.id order by cl.stock_item_id for update of cl
 loop
 if not l.active then raise exception 'Inactive stock item'; end if;
 if exists(select 1 from bar_private.stock_openings where stock_item_id=l.stock_item_id) or exists(select 1 from bar_private.stock_movements where stock_item_id=l.stock_item_id) then raise exception 'Item already initialized or has movements'; end if;
 if l.counted_quantity=0 and coalesce(l.opening_value_ron,0)<>0 then raise exception 'Zero quantity must have zero value'; end if;
 v:=case when l.counted_quantity=0 then 0 else l.opening_value_ron end;
 insert into bar_private.stock_openings(stock_item_id,count_line_id,effective_day,counted_at,quantity,inventory_value_ron,cost_evidence,confirmed_by)
 values(l.stock_item_id,l.id,p_day,c.counted_at,l.counted_quantity,v,l.opening_cost_evidence,p_actor);
 if l.counted_quantity>0 then
 insert into bar_private.stock_movements(stock_item_id,effective_at,movement_type,quantity_delta,value_delta_ron,source_key,actor_id,reason)
 values(l.stock_item_id,p_day::timestamp at time zone 'Europe/Bucharest','opening',l.counted_quantity,v,'opening:'||l.id,p_actor,'Confirmed physical opening count');
 end if;
 n:=n+1;
 end loop;
 update bar_private.stock_counts set status='confirmed',effective_day=p_day,confirmed_by=p_actor,confirmed_at=clock_timestamp() where id=c.id;
 insert into bar_private.audit_log(member_id,action,entity_type,entity_id,details) values(p_actor,'stock.opening.post','stock_count',c.id::text,jsonb_build_object('day',p_day,'items',n));
 return n;
end $$;
revoke all on function bar_private.post_opening_count(uuid,date,uuid) from public,anon,authenticated,service_role;

create view bar_private.effective_stock_movements with (security_invoker=true) as
select m.* from bar_private.stock_movements m
where m.movement_type<>'reversal' and not exists(select 1 from bar_private.stock_movements r where r.movement_type='reversal' and r.reverses_id=m.id);
revoke all on bar_private.effective_stock_movements from public,anon,authenticated,service_role;

create view bar_private.stock_daily_valuation with (security_invoker=true) as
with recursive flows as (
 select m.stock_item_id,(m.effective_at at time zone 'Europe/Bucharest')::date as business_day,
 coalesce(sum(m.quantity_delta) filter(where m.quantity_delta>0),0)::numeric as qty_in,
 coalesce(-sum(m.quantity_delta) filter(where m.quantity_delta<0),0)::numeric as qty_out,
 case when count(*) filter(where m.quantity_delta>0 and (m.value_delta_ron is null or m.value_delta_ron<0))>0 then null::numeric
 else coalesce(sum(m.value_delta_ron) filter(where m.quantity_delta>0),0)::numeric end as value_in
 from bar_private.effective_stock_movements m join bar_private.stock_openings o on o.stock_item_id=m.stock_item_id
 where m.movement_type<>'opening' and (m.effective_at at time zone 'Europe/Bucharest')::date>=o.effective_day
 group by m.stock_item_id,(m.effective_at at time zone 'Europe/Bucharest')::date
), all_days as (
 select stock_item_id,effective_day as business_day from bar_private.stock_openings
 union select stock_item_id,business_day from flows
), days as (
 select d.stock_item_id,d.business_day,row_number() over(partition by d.stock_item_id order by d.business_day) as seq,
 coalesce(f.qty_in,0)::numeric as qty_in,coalesce(f.qty_out,0)::numeric as qty_out,
 case when f.business_day is null then 0::numeric else f.value_in end as value_in
 from all_days d left join flows f using(stock_item_id,business_day)
), walk(stock_item_id,business_day,seq,beginning_quantity,beginning_value_ron,quantity_in,value_in_ron,quantity_out,unit_cost_ron,cost_out_ron,closing_quantity,closing_value_ron,status) as (
 select o.stock_item_id,o.effective_day-1,0::bigint,o.quantity::numeric,o.inventory_value_ron::numeric,
 0::numeric,0::numeric,0::numeric,null::numeric,0::numeric,o.quantity::numeric,o.inventory_value_ron::numeric,'baseline'::text
 from bar_private.stock_openings o
 union all
 select d.stock_item_id,d.business_day,d.seq,w.closing_quantity,w.closing_value_ron,d.qty_in,d.value_in,d.qty_out,
 c.avg_cost,c.out_cost,(a.available_qty-d.qty_out)::numeric,
 case when a.available_qty-d.qty_out=0 then 0::numeric when a.available_qty-d.qty_out<0 or a.available_value is null or c.out_cost is null then null::numeric else (a.available_value-c.out_cost)::numeric end,
 case when w.closing_quantity<0 or a.available_qty-d.qty_out<0 then 'negative_stock' when a.available_value is null or c.out_cost is null then 'unvalued' else 'valued' end::text
 from walk w join days d on d.stock_item_id=w.stock_item_id and d.seq=w.seq+1
 cross join lateral (select (w.closing_quantity+d.qty_in)::numeric as available_qty,
 case when w.closing_quantity<0 or w.closing_value_ron is null or d.value_in is null then null::numeric else (w.closing_value_ron+d.value_in)::numeric end as available_value) a
 cross join lateral (select
 case when a.available_qty>0 and a.available_value>=0 then round(a.available_value/a.available_qty,12)::numeric else null::numeric end as avg_cost,
 case when d.qty_out=0 then 0::numeric when a.available_qty>0 and d.qty_out<=a.available_qty and a.available_value>=0 then
 case when d.qty_out=a.available_qty then a.available_value else round(a.available_value*d.qty_out/a.available_qty,6)::numeric end else null::numeric end as out_cost) c
)
select stock_item_id,business_day,beginning_quantity,beginning_value_ron,quantity_in,value_in_ron,quantity_out,unit_cost_ron,cost_out_ron,closing_quantity,closing_value_ron,status
from walk where seq>0;
revoke all on bar_private.stock_daily_valuation from public,anon,authenticated,service_role;

create view bar_private.stock_movement_daily_cost with (security_invoker=true) as
with base as (
 select m.id as movement_id,m.stock_item_id,m.sales_row_id,m.movement_type,(m.effective_at at time zone 'Europe/Bucharest')::date as business_day,m.quantity_delta,
 d.cost_out_ron as total_daily_cost,
 case when d.quantity_out>0 and d.cost_out_ron is not null then round(d.cost_out_ron*(-m.quantity_delta)/d.quantity_out,6) end as allocated
 from bar_private.effective_stock_movements m
 left join bar_private.stock_daily_valuation d on d.stock_item_id=m.stock_item_id and d.business_day=(m.effective_at at time zone 'Europe/Bucharest')::date
 where m.quantity_delta<0
), ranked as (
 select *,row_number() over(partition by stock_item_id,business_day order by movement_id desc) as rn,
 sum(allocated) over(partition by stock_item_id,business_day) as allocated_total from base
)
select movement_id,stock_item_id,sales_row_id,movement_type,business_day,quantity_delta,
 case when total_daily_cost is null then null::numeric when rn=1 then total_daily_cost-allocated_total+allocated else allocated end as cost_ron
from ranked;
revoke all on bar_private.stock_movement_daily_cost from public,anon,authenticated,service_role;

create or replace view bar_private.stock_balance with (security_invoker=true) as
with quantities as (select stock_item_id,sum(quantity_delta) as quantity,count(*) as movement_count from bar_private.stock_movements group by stock_item_id),
latest as (select distinct on(stock_item_id) stock_item_id,closing_value_ron from bar_private.stock_daily_valuation order by stock_item_id,business_day desc)
select s.id as stock_item_id,s.base_unit,coalesce(q.quantity,0)::numeric as quantity,l.closing_value_ron::numeric as inventory_value_ron,
coalesce(q.movement_count,0)::bigint as movement_count
from bar_private.stock_items s left join quantities q on q.stock_item_id=s.id left join latest l on l.stock_item_id=s.id;
revoke all on bar_private.stock_balance from public,anon,authenticated,service_role;
comment on view bar_private.stock_daily_valuation is 'Managerial daily weighted average. Late imports replay later valuation automatically; same-day additions are treated as available before daily aggregate outflows. Negative or unknown stock cost remains explicitly flagged. Not statutory accounting until approved.';
