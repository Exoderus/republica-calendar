begin;

create or replace function bar_private.purchase_forecast() returns jsonb
language sql stable security invoker set search_path=pg_catalog as $$
 with today as (
   select (now() at time zone 'Europe/Bucharest')::date as day
 ), covered as (
   select c.business_day from bar_private.sales_day_coverage c cross join today t
   join bar_private.sales_day_postings p using (import_id,business_day,scope_key)
   where c.scope_key='bar_all' and c.business_day>=t.day-30 and c.business_day<t.day
     and not exists(select 1 from bar_private.sales_day_posting_reversals r where r.posting_id=p.id)
 ), use_by_item as (
   select m.stock_item_id,sum(-m.quantity_delta) as used
   from bar_private.effective_stock_movements m
   join covered c on (m.effective_at at time zone 'Europe/Bucharest')::date=c.business_day
   where m.quantity_delta<0 and m.movement_type in ('sale','protocol','staff','waste')
   group by m.stock_item_id
 ), basis as (
   select i.id,i.name,i.base_unit,i.reorder_point,i.safety_stock,i.purchase_lead_days,i.purchase_cover_days,
     case when o.stock_item_id is not null then coalesce(b.quantity,o.quantity) end as quantity,
     (select count(*) from covered c where c.business_day>=o.effective_day) as observed_days,
     coalesce(u.used,0) as used,
     greatest(i.reorder_point,i.safety_stock,0) as stock_floor
   from bar_private.stock_items i left join bar_private.stock_openings o on o.stock_item_id=i.id
   left join bar_private.stock_balance b on b.stock_item_id=i.id
   left join use_by_item u on u.stock_item_id=i.id
   where i.active
 ), rates as (
   select basis.*,case when observed_days>=3 then used/observed_days end as daily_rate
   from basis
 ), thresholds as (
   select rates.*,
     case when quantity is null then null
          when quantity<=stock_floor then 0
          when daily_rate>0 then least(3650,ceil((quantity-stock_floor)/daily_rate))::int end as days_to_floor,
     case when quantity is not null and daily_rate>0
         then least(3650,ceil(greatest(0,quantity)/daily_rate))::int end as days_to_empty
   from rates
 ), projections as (
   select thresholds.*,case when days_to_floor=0 then 0
     when days_to_floor is not null and purchase_lead_days is not null
       then greatest(0,days_to_floor-purchase_lead_days) end as order_in_days
   from thresholds
 ), quantities as (
   select projections.*,
     case when daily_rate>0 and order_in_days is not null and purchase_lead_days is not null and purchase_cover_days is not null
     then greatest(0,ceil(stock_floor+daily_rate*(order_in_days+purchase_lead_days+purchase_cover_days)-quantity)) end as order_quantity
   from projections
 )
 select jsonb_build_object(
   'as_of', (select day from today),
   'covered_days', (select count(*) from covered),
   'inactive_materials', (select count(*) from bar_private.stock_items where not active),
   'items',coalesce((select jsonb_agg(to_jsonb(p)-'used'-'stock_floor' order by order_in_days nulls last,name,id)
     from quantities p),'[]'::jsonb));
$$;

commit;
