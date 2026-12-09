-- POS staging only: never included in financial totals until reconciled.
create table bar_private.pos_sync_batches (
 id uuid primary key default gen_random_uuid(),
 source text not null check(source in ('touch','lemon')),
 device_key text not null,
 external_batch_id uuid not null,
 window_start timestamp not null,
 window_end timestamp not null check(window_end>window_start),
 received_at timestamptz not null default now(),
 unique(device_key,source,external_batch_id)
);
create table bar_private.pos_staged_lines (
 source text not null check(source in ('touch','lemon')),
 external_line_id bigint not null,
 external_header_id bigint not null,
 external_product_id bigint not null,
 sold_at_local timestamp not null,
 quantity numeric(18,6) not null,
 unit_price_ron numeric(18,6),
 reported_line_value_ron numeric(18,6),
 status_code integer,
 terminal_id bigint,
 order_line_id bigint,
 raw_tax_code text,
 raw_discount_value numeric(18,6),
 raw_discount_percent numeric(18,6),
 batch_id uuid not null references bar_private.pos_sync_batches,
 first_seen_at timestamptz not null default now(),
 last_seen_at timestamptz not null default now(),
 primary key(source,external_line_id)
);
create index pos_staged_lines_date_idx on bar_private.pos_staged_lines(sold_at_local);
create index pos_staged_lines_header_idx on bar_private.pos_staged_lines(source,external_header_id);
create table bar_private.pos_line_reviews (
 id uuid primary key default gen_random_uuid(),
 source text not null,
 external_line_id bigint not null,
 decision text not null check(decision in ('commercial','protocol','staff','tip','void','duplicate','unresolved')),
 reason text not null check(length(btrim(reason))>0),
 reviewed_by uuid not null references bar_private.members,
 reviewed_at timestamptz not null default now(),
 foreign key(source,external_line_id) references bar_private.pos_staged_lines
);
alter table bar_private.pos_sync_batches enable row level security;
alter table bar_private.pos_staged_lines enable row level security;
alter table bar_private.pos_line_reviews enable row level security;
revoke all on bar_private.pos_sync_batches,bar_private.pos_staged_lines,bar_private.pos_line_reviews from public,anon,authenticated,service_role;
comment on table bar_private.pos_staged_lines is 'Unverified source snapshots only; local time Europe/Bucharest. Do not aggregate into revenue. Reconcile cross-source overlap, fiscal totals, tax mapping and corrections before posting.';
