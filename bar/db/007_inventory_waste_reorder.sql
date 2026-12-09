-- 007 · Physical inventory, losses, stock thresholds and replenishment proposals.

create table bar_private.inventory_counts (
 id uuid primary key default gen_random_uuid(),
 counted_at timestamptz not null,
 scope text not null default 'full' check (scope in ('full','partial')),
 status text not null default 'draft' check (status in ('draft','posted','cancelled')),
 notes text,
 created_by uuid not null references bar_private.members,
 created_at timestamptz not null default now(),
 posted_by uuid references bar_private.members,
 posted_at timestamptz,
 result jsonb
);
create table bar_private.inventory_count_lines (
 count_id uuid not null references bar_private.inventory_counts on delete cascade,
 stock_item_id uuid not null references bar_private.stock_items,
 counted_qty_base numeric(18,6) not null check (counted_qty_base >= 0),
 expected_qty_base numeric(18,6),
 variance_qty numeric(18,6),
 variance_value numeric(16,4),
 counted_by uuid references bar_private.members,
 primary key (count_id, stock_item_id)
);
create function bar_private.guard_count_line() returns trigger
language plpgsql security invoker set search_path = pg_catalog as $$
declare st text;
begin
 select status into st from bar_private.inventory_counts where id = case when tg_op='DELETE' then old.count_id else new.count_id end;
 if st <> 'draft' then
   raise exception 'Inventarul este % și nu mai poate fi modificat', st;
 end if;
 if tg_op='DELETE' then return old; end if; return new;
end $$;
create trigger guard_count_line before insert or update or delete on bar_private.inventory_count_lines
for each row execute function bar_private.guard_count_line();

-- Full count: items not listed are treated as counted 0. Partial count: only listed items are adjusted.
create function bar_private.post_inventory_count(p_count uuid, p_actor uuid) returns jsonb
language plpgsql security invoker set search_path = pg_catalog as $$
declare c bar_private.inventory_counts; l record; b bar_private.stock_balances; diff numeric; m bar_private.stock_movements;
        plus numeric := 0; minus numeric := 0; n int := 0; warnings jsonb := '[]'::jsonb; last_sales date; v_result jsonb;
begin
 perform bar_private.require_member(p_actor, array['finance','operations']);
 perform pg_advisory_xact_lock(hashtext('bar_private.post_sales'));
 select * into c from bar_private.inventory_counts where id=p_count for update;
 if c.id is null then raise exception 'Inventar inexistent'; end if;
 if c.status <> 'draft' then raise exception 'Inventarul este %', c.status; end if;
 if exists (select 1 from bar_private.sales_import_batches where status in ('staged','validated')
            and period_from <= bar_private.business_date(c.counted_at)) then
   raise exception 'Există importuri de vânzări neînregistrate până la data inventarului; înregistrați-le sau respingeți-le înainte';
 end if;
 select max(business_date) into last_sales from bar_private.sales_lines;
 if last_sales is null or last_sales < bar_private.business_date(c.counted_at) - 1 then
   warnings := warnings || jsonb_build_array(format('Ultimele vânzări înregistrate sunt din %s; diferențele pot include vânzări neimportate', coalesce(last_sales::text,'—')));
 end if;
 if c.scope='full' then
   insert into bar_private.inventory_count_lines(count_id,stock_item_id,counted_qty_base,counted_by)
   select p_count, s.id, 0, p_actor from bar_private.stock_items s
    where s.active and not exists (select 1 from bar_private.inventory_count_lines x where x.count_id=p_count and x.stock_item_id=s.id);
 end if;
 for l in select * from bar_private.inventory_count_lines where count_id=p_count order by stock_item_id loop
   insert into bar_private.stock_balances(stock_item_id) values (l.stock_item_id) on conflict do nothing;
   select * into b from bar_private.stock_balances where stock_item_id=l.stock_item_id for update;
   diff := l.counted_qty_base - b.quantity_base;
   if diff <> 0 then
     m := bar_private.apply_movement(l.stock_item_id,'inventory',diff,null,c.counted_at,'inventory_count',p_count::text,p_actor);
     if diff > 0 then plus := plus + m.value_net; else minus := minus + m.value_net; end if;
   end if;
   update bar_private.inventory_count_lines set expected_qty_base=b.quantity_base, variance_qty=diff,
          variance_value=round(diff*b.avg_unit_cost,4)
    where count_id=p_count and stock_item_id=l.stock_item_id;
   n := n + 1;
 end loop;
 v_result := jsonb_build_object('items',n,'surplus_value',round(plus,2),'shortage_value',round(minus,2),'net_value',round(plus+minus,2),'warnings',warnings);
 update bar_private.inventory_counts set status='posted', posted_by=p_actor, posted_at=now(), result=v_result where id=p_count;
 perform bar_private.audit(p_actor,'inventory.post','inventory_count',p_count::text,v_result);
 return v_result;
end $$;

create table bar_private.waste_records (
 id uuid primary key default gen_random_uuid(),
 stock_item_id uuid not null references bar_private.stock_items,
 quantity_base numeric(18,6) not null check (quantity_base > 0),
 reason text not null check (reason in ('spillage','breakage','expired','quality','staff','protocol','tasting','theft_suspected','other')),
 note text,
 occurred_at timestamptz not null,
 recorded_by uuid not null references bar_private.members,
 movement_id bigint not null references bar_private.stock_movements,
 value_net numeric(16,4) not null,
 check (reason <> 'other' or length(btrim(coalesce(note,''))) > 0)
);
create trigger waste_append_only before update or delete on bar_private.waste_records
for each row execute function bar_private.forbid_change();

create function bar_private.record_waste(p_item uuid, p_qty numeric, p_reason text, p_note text, p_at timestamptz, p_actor uuid) returns uuid
language plpgsql security invoker set search_path = pg_catalog as $$
declare m bar_private.stock_movements; wid uuid := gen_random_uuid();
begin
 perform bar_private.require_member(p_actor, array['finance','operations']);
 if p_qty is null or p_qty <= 0 then raise exception 'Cantitatea pierdută trebuie să fie pozitivă'; end if;
 m := bar_private.apply_movement(p_item,'waste',-p_qty,null,p_at,'waste',wid::text,p_actor);
 insert into bar_private.waste_records(id,stock_item_id,quantity_base,reason,note,occurred_at,recorded_by,movement_id,value_net)
 values (wid,p_item,p_qty,p_reason,p_note,p_at,p_actor,m.id,-m.value_net);
 perform bar_private.audit(p_actor,'stock.waste','waste',wid::text,jsonb_build_object('item',p_item,'qty',p_qty,'reason',p_reason,'value',-m.value_net));
 return wid;
end $$;

-- Replenishment proposal: average daily consumption over a lookback window, reorder point and target level.
-- reorder_point / par_level set on the item win over computed values. Quantities rounded up to the preferred package.
create function bar_private.reorder_proposals(p_as_of date default current_date, p_lookback_days int default 28, p_cover_days int default 7)
returns table(stock_item_id uuid, sku text, name text, base_unit text, on_hand numeric, avg_daily_use numeric,
              reorder_point numeric, target_level numeric, below_reorder boolean, proposed_base numeric,
              package_name text, packages integer, supplier text, est_cost_net numeric)
language sql stable security invoker set search_path = pg_catalog as $$
 with use as (
  select m.stock_item_id, -sum(m.quantity_base) / greatest(p_lookback_days,1) daily
    from bar_private.stock_movements m
   where m.movement_type in ('sale','waste')
     and bar_private.business_date(m.occurred_at) > p_as_of - p_lookback_days and bar_private.business_date(m.occurred_at) <= p_as_of
   group by m.stock_item_id
 ), calc as (
  select s.*, coalesce(b.quantity_base,0) qoh, coalesce(b.avg_unit_cost,0) avgc, greatest(coalesce(u.daily,0),0) daily,
         coalesce(s.reorder_point, greatest(coalesce(u.daily,0),0)*s.lead_time_days + coalesce(s.safety_stock,0)) rp
    from bar_private.stock_items s
    left join bar_private.stock_balances b on b.stock_item_id=s.id
    left join use u on u.stock_item_id=s.id
   where s.active
 ), tgt as (
  select c.*, greatest(coalesce(c.par_level, c.daily*(c.lead_time_days+p_cover_days) + coalesce(c.safety_stock,0)), c.rp) target
    from calc c
 )
 select t.id, t.sku, t.name, t.base_unit, round(t.qoh,3), round(t.daily,3), round(t.rp,3), round(t.target,3),
        t.qoh <= t.rp and t.rp > 0,
        case when t.qoh <= t.rp and t.rp > 0 then
          case when pk.quantity_in_base_units is not null then ceil(greatest(t.target-t.qoh,0)/pk.quantity_in_base_units)*pk.quantity_in_base_units
               else round(greatest(t.target-t.qoh,0),3) end
        else 0 end,
        pk.name,
        case when t.qoh <= t.rp and t.rp > 0 and pk.quantity_in_base_units is not null
             then ceil(greatest(t.target-t.qoh,0)/pk.quantity_in_base_units)::int end,
        sp.name,
        case when t.qoh <= t.rp and t.rp > 0 then
          round(t.avgc * case when pk.quantity_in_base_units is not null then ceil(greatest(t.target-t.qoh,0)/pk.quantity_in_base_units)*pk.quantity_in_base_units
                              else greatest(t.target-t.qoh,0) end, 2) else 0 end
   from tgt t
   left join bar_private.stock_packages pk on pk.id=t.preferred_package_id
   left join bar_private.suppliers sp on sp.id=t.preferred_supplier_id
  order by (t.qoh <= t.rp and t.rp > 0) desc, sp.name nulls last, t.name;
$$;

create view bar_private.stock_status as
 select s.id stock_item_id, s.sku, s.name, s.base_unit, coalesce(b.quantity_base,0) on_hand, coalesce(b.avg_unit_cost,0) avg_unit_cost,
        round(coalesce(b.quantity_base,0)*coalesce(b.avg_unit_cost,0),2) value_net,
        coalesce(b.quantity_base,0) < 0 negative_stock,
        s.reorder_point, s.safety_stock, s.par_level
   from bar_private.stock_items s left join bar_private.stock_balances b on b.stock_item_id=s.id
  where s.active;

do $$ declare t record; begin
 for t in select tablename from pg_tables where schemaname='bar_private' loop
   execute format('alter table bar_private.%I enable row level security', t.tablename);
 end loop;
end $$;
revoke all on all tables in schema bar_private from public, anon, authenticated, service_role;
revoke all on all sequences in schema bar_private from public, anon, authenticated, service_role;
revoke all on all functions in schema bar_private from public, anon, authenticated, service_role;
