begin;

create or replace function bar_private.post_opening_count(p_count uuid,p_day date,p_actor uuid) returns integer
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
 for l in select cl.*,s.active,s.base_unit from bar_private.stock_count_lines cl join bar_private.stock_items s on s.id=cl.stock_item_id where cl.count_id=c.id order by cl.stock_item_id for update of cl
 loop
 if exists(select 1 from bar_private.stock_openings where stock_item_id=l.stock_item_id) or exists(select 1 from bar_private.stock_movements where stock_item_id=l.stock_item_id) then raise exception 'Item already initialized or has movements'; end if;
 if l.counted_quantity=0 and coalesce(l.opening_value_ron,0)<>0 then raise exception 'Zero quantity must have zero value'; end if;
 if l.base_unit='pcs' and l.counted_quantity<>trunc(l.counted_quantity) then
   raise exception 'Cantitatea în bucăți trebuie să fie un număr întreg.';
 end if;
 if not l.active then
   perform bar_private.purchase_setup('catalog.stock.enable',jsonb_build_object('id',l.stock_item_id),p_actor);
 end if;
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

commit;
