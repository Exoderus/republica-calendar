-- Append-only stock ledger foundation; no opening balances or actual receipts seeded.
create table bar_private.stock_movements (
 id uuid primary key default gen_random_uuid(),
 stock_item_id uuid not null references bar_private.stock_items,
 effective_at timestamptz not null,
 recorded_at timestamptz not null default now(),
 movement_type text not null check(movement_type in ('opening','receipt','sale','waste','staff','protocol','adjustment','reversal')),
 quantity_delta numeric(18,6) not null check(quantity_delta<>0),
 value_delta_ron numeric(18,6),
 source_key text not null unique check(length(btrim(source_key))>0),
 receipt_line_id uuid unique references bar_private.receipt_lines,
 sales_row_id uuid references bar_private.sales_import_rows,
 recipe_id uuid references bar_private.recipe_versions,
 reverses_id uuid unique references bar_private.stock_movements,
 actor_id uuid not null references bar_private.members,
 reason text not null check(length(btrim(reason))>0),
 check((movement_type='receipt')=(receipt_line_id is not null)),
 check((movement_type='reversal')=(reverses_id is not null)),
 check(movement_type not in ('opening','receipt') or quantity_delta>0),
 check(movement_type not in ('sale','waste','staff','protocol') or quantity_delta<0),
 check(movement_type not in ('sale','protocol','staff') or sales_row_id is not null or movement_type<>'sale')
);
create index stock_movements_item_time_idx on bar_private.stock_movements(stock_item_id,effective_at,recorded_at);
create function bar_private.prevent_stock_mutation() returns trigger
language plpgsql security invoker set search_path=pg_catalog as $$
begin raise exception 'Stock ledger is append-only; post a compensating movement'; end $$;
create trigger stock_movements_immutable before update or delete on bar_private.stock_movements
for each row execute function bar_private.prevent_stock_mutation();
create trigger stock_movements_no_truncate before truncate on bar_private.stock_movements
for each statement execute function bar_private.prevent_stock_mutation();
create table bar_private.stock_counts (
 id uuid primary key default gen_random_uuid(),
 counted_at timestamptz not null,
 status text not null default 'draft' check(status in ('draft','confirmed','void')),
 counted_by uuid not null references bar_private.members,
 confirmed_by uuid references bar_private.members,
 confirmed_at timestamptz,
 check(status<>'confirmed' or (confirmed_by is not null and confirmed_at is not null))
);
create table bar_private.stock_count_lines (
 id uuid primary key default gen_random_uuid(),
 count_id uuid not null references bar_private.stock_counts,
 stock_item_id uuid not null references bar_private.stock_items,
 counted_quantity numeric(18,6) not null check(counted_quantity>=0),
 expected_quantity numeric(18,6),
 adjustment_id uuid unique references bar_private.stock_movements,
 unique(count_id,stock_item_id)
);
alter table bar_private.stock_movements enable row level security;
alter table bar_private.stock_counts enable row level security;
alter table bar_private.stock_count_lines enable row level security;
create view bar_private.stock_balance with (security_invoker=true) as
 select s.id as stock_item_id,s.base_unit,
 coalesce(sum(m.quantity_delta),0) as quantity,
 case when count(m.id)=0 or count(m.id)<>count(m.value_delta_ron) then null else sum(m.value_delta_ron) end as inventory_value_ron,
 count(m.id) as movement_count
 from bar_private.stock_items s left join bar_private.stock_movements m on m.stock_item_id=s.id
 group by s.id,s.base_unit;
revoke all on all tables in schema bar_private from public,anon,authenticated,service_role;
revoke all on function bar_private.prevent_stock_mutation() from public,anon,authenticated,service_role;
comment on table bar_private.stock_movements is 'Foundation only. Posting functions must validate receipts, recipe snapshots, reversal links, active actor, period coverage and weighted-average valuation before any operational grants.';
comment on view bar_private.stock_balance is 'No movement is not a verified opening stock; null value means unknown valuation. No operational access until posting workflow tested.';
