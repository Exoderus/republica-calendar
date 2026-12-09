-- Managerial finance configuration. No real budget or tax assumptions are seeded.
create table bar_private.expense_categories (
 id uuid primary key default gen_random_uuid(), code text not null unique,
 name text not null check(length(btrim(name))>0),
 behavior text not null check(behavior in ('fixed','semi_variable','variable')),
 active boolean not null default true
);
insert into bar_private.expense_categories(code,name,behavior) values
 ('rent','Chirie','fixed'),('employer_payroll','Cost salarial total angajator','fixed'),
 ('internet','Internet și telecomunicații','fixed'),('electricity','Energie electrică','semi_variable'),
 ('water','Apă și canalizare','semi_variable'),('maintenance','Mentenanță și servicii','semi_variable'),
 ('cleaning','Curățenie','semi_variable'),('insurance','Asigurări','fixed'),
 ('payment_fees','Comisioane plăți','variable'),('other_fixed','Alte costuri fixe','fixed'),
 ('other_variable','Alte costuri variabile','variable');
create table bar_private.finance_months (
 month_start date primary key check(month_start=date_trunc('month',month_start::timestamp)::date),
 status text not null default 'draft' check(status in ('draft','approved','closed')),
 planned_open_days integer check(planned_open_days between 1 and 31),
 expected_net_to_gross_ratio numeric(10,8) check(expected_net_to_gross_ratio>0 and expected_net_to_gross_ratio<=1),
 expected_cogs_pct_net numeric(9,4) check(expected_cogs_pct_net>=0),
 expected_variable_pct_net numeric(9,4) check(expected_variable_pct_net>=0),
 expected_noncommercial_pct_net numeric(9,4) check(expected_noncommercial_pct_net>=0),
 tax_regime text not null default 'unconfirmed' check(tax_regime in ('unconfirmed','turnover','profit','none')),
 tax_rate_pct numeric(9,4) check(tax_rate_pct between 0 and 100),
 tax_note text, expense_review_through date,
 approved_by uuid references bar_private.members,approved_at timestamptz,
 check(tax_regime='unconfirmed' or (tax_rate_pct is not null and length(btrim(coalesce(tax_note,'')))>0)),
 check(tax_regime<>'none' or tax_rate_pct=0),
 check(status='draft' or (approved_by is not null and approved_at is not null))
);
create table bar_private.finance_operating_days (
 business_day date primary key,
 month_start date not null references bar_private.finance_months,
 planned_open boolean not null,
 note text,
 check(month_start=date_trunc('month',business_day::timestamp)::date)
);
create table bar_private.expense_budget_lines (
 id uuid primary key default gen_random_uuid(),
 month_start date not null references bar_private.finance_months,
 category_id uuid not null references bar_private.expense_categories,
 label text not null check(length(btrim(label))>0),
 planned_cost_ron numeric(14,2) not null check(planned_cost_ron>=0),
 basis text not null check(basis in ('estimate','contract','prior_actual','other')),
 basis_note text not null check(length(btrim(basis_note))>0),
 finalized boolean not null default false,
 unique(month_start,category_id,label)
);
create table bar_private.expense_entries (
 id uuid primary key default gen_random_uuid(),
 category_id uuid not null references bar_private.expense_categories,
 budget_line_id uuid references bar_private.expense_budget_lines,
 invoice_line_id uuid unique references bar_private.purchase_invoice_lines,
 incurred_date date not null,
 label text not null check(length(btrim(label))>0),
 net_ron numeric(14,2) not null,
 vat_ron numeric(14,2) not null,
 recoverable_vat_ron numeric(14,2) not null,
 allocation_pct numeric(7,4) not null check(allocation_pct>0 and allocation_pct<=100),
 allocation_note text not null check(length(btrim(allocation_note))>0),
 source_kind text not null check(source_kind in ('invoice','payroll','contract','manual','correction')),
 source_ref text not null check(length(btrim(source_ref))>0),
 status text not null default 'draft' check(status in ('draft','confirmed','void')),
 created_by uuid not null references bar_private.members,
 confirmed_by uuid references bar_private.members,confirmed_at timestamptz,
 cost_ron numeric(14,2) generated always as (round((net_ron+vat_ron-recoverable_vat_ron)*allocation_pct/100,2)) stored,
 check(recoverable_vat_ron between least(vat_ron,0) and greatest(vat_ron,0)),
 check((source_kind='invoice')=(invoice_line_id is not null)),
 check(status<>'confirmed' or (confirmed_by is not null and confirmed_at is not null)),
 unique(source_kind,source_ref)
);
create index expense_entries_date_idx on bar_private.expense_entries(incurred_date,status);
do $$ declare t text; begin
 foreach t in array array['expense_categories','finance_months','finance_operating_days','expense_budget_lines','expense_entries'] loop
 execute format('alter table bar_private.%I enable row level security',t);
 end loop;
end $$;
revoke all on bar_private.expense_categories,bar_private.finance_months,bar_private.finance_operating_days,bar_private.expense_budget_lines,bar_private.expense_entries from public,anon,authenticated,service_role;

create function bar_private.guard_expense_entry() returns trigger
language plpgsql security invoker set search_path=pg_catalog as $$
begin
 if old.status<>'draft' then raise exception 'Confirmed expense is immutable; correction entry required'; end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
create trigger expense_entries_guard before update or delete on bar_private.expense_entries for each row execute function bar_private.guard_expense_entry();

create function bar_private.confirm_expense(p_expense uuid,p_actor uuid) returns integer
language plpgsql security invoker set search_path=pg_catalog as $$
declare e bar_private.expense_entries%rowtype;
begin
 perform 1 from bar_private.members where id=p_actor and active and role in ('admin','finance') for share;
 if not found then raise exception 'Unauthorized actor'; end if;
 select * into e from bar_private.expense_entries where id=p_expense for update;
 if not found then raise exception 'Expense missing'; end if;
 if e.status='confirmed' then return 0; end if;
 if e.status<>'draft' or e.incurred_date>(clock_timestamp() at time zone 'Europe/Bucharest')::date then raise exception 'Invalid expense'; end if;
 if not exists(select 1 from bar_private.expense_categories where id=e.category_id and active) then raise exception 'Inactive expense category'; end if;
 if exists(select 1 from bar_private.finance_months where month_start=date_trunc('month',e.incurred_date::timestamp)::date and status='closed') then raise exception 'Finance month is closed'; end if;
 if e.budget_line_id is not null and not exists(select 1 from bar_private.expense_budget_lines b where b.id=e.budget_line_id and b.category_id=e.category_id and b.month_start=date_trunc('month',e.incurred_date::timestamp)::date) then raise exception 'Expense budget allocation mismatch'; end if;
 if e.invoice_line_id is not null and not exists(select 1 from bar_private.purchase_invoice_lines l join bar_private.purchase_invoices i on i.id=l.invoice_id where l.id=e.invoice_line_id and i.status='validated' and l.line_kind='expense' and l.net_amount=e.net_ron and l.tax_amount=e.vat_ron and l.recoverable_tax_amount=e.recoverable_vat_ron) then raise exception 'Invoice expense does not match validated source'; end if;
 update bar_private.expense_entries set status='confirmed',confirmed_by=p_actor,confirmed_at=clock_timestamp() where id=e.id;
 insert into bar_private.audit_log(member_id,action,entity_type,entity_id,details) values(p_actor,'expense.confirm','expense',e.id::text,jsonb_build_object('cost_ron',e.cost_ron,'allocation_pct',e.allocation_pct));
 return 1;
end $$;

create function bar_private.approve_finance_month(p_month date,p_actor uuid) returns integer
language plpgsql security invoker set search_path=pg_catalog as $$
declare f bar_private.finance_months%rowtype; actual_days integer; calendar_days integer;
begin
 perform 1 from bar_private.members where id=p_actor and active and role in ('admin','finance') for share;
 if not found then raise exception 'Unauthorized actor'; end if;
 select * into f from bar_private.finance_months where month_start=p_month for update;
 if not found or f.status='closed' then raise exception 'Missing or closed finance month'; end if;
 calendar_days:=((p_month+interval '1 month')::date-p_month);
 if f.planned_open_days is null or f.planned_open_days>calendar_days or f.expected_net_to_gross_ratio is null or f.expected_cogs_pct_net is null or f.expected_variable_pct_net is null or f.expected_noncommercial_pct_net is null or f.tax_regime='unconfirmed' or f.tax_rate_pct is null then raise exception 'Finance assumptions incomplete'; end if;
 if not exists(select 1 from bar_private.expense_budget_lines b join bar_private.expense_categories c on c.id=b.category_id where b.month_start=p_month and c.behavior in ('fixed','semi_variable')) then raise exception 'No fixed cost budget'; end if;
 select count(*) into actual_days from bar_private.finance_operating_days where month_start=p_month;
 if actual_days<>0 and (actual_days<>calendar_days or (select count(*) from bar_private.finance_operating_days where month_start=p_month and planned_open)<>f.planned_open_days) then raise exception 'Operating-day plan incomplete or inconsistent'; end if;
 update bar_private.finance_months set status='approved',approved_by=p_actor,approved_at=clock_timestamp() where month_start=p_month;
 insert into bar_private.audit_log(member_id,action,entity_type,entity_id,details) values(p_actor,'finance.month.approve','finance_month',p_month::text,jsonb_build_object('tax_regime',f.tax_regime,'planned_open_days',f.planned_open_days));
 return 1;
end $$;
revoke all on function bar_private.guard_expense_entry(),bar_private.confirm_expense(uuid,uuid),bar_private.approve_finance_month(date,uuid) from public,anon,authenticated,service_role;

create view bar_private.finance_fixed_forecast with (security_invoker=true) as
with budgeted as (
 select b.month_start,b.id,b.planned_cost_ron,b.finalized,coalesce(sum(e.cost_ron) filter(where e.status='confirmed'),0)::numeric as actual_cost
 from bar_private.expense_budget_lines b join bar_private.expense_categories c on c.id=b.category_id
 left join bar_private.expense_entries e on e.budget_line_id=b.id
 where c.behavior in ('fixed','semi_variable')
 group by b.month_start,b.id,b.planned_cost_ron,b.finalized
), unbudgeted as (
 select date_trunc('month',e.incurred_date::timestamp)::date as month_start,sum(e.cost_ron)::numeric as actual_cost
 from bar_private.expense_entries e join bar_private.expense_categories c on c.id=e.category_id
 where e.status='confirmed' and e.budget_line_id is null and c.behavior in ('fixed','semi_variable') group by 1
), bsum as (
 select month_start,sum(planned_cost_ron)::numeric as budget_cost,sum(actual_cost)::numeric as actual_cost,
 sum(case when finalized then actual_cost else greatest(planned_cost_ron,actual_cost) end)::numeric as forecast_cost
 from budgeted group by month_start
)
select f.month_start,bs.budget_cost,
 (coalesce(bs.actual_cost,0)+coalesce(u.actual_cost,0))::numeric as booked_fixed_cost,
 case when bs.budget_cost is null then null::numeric else (bs.forecast_cost+coalesce(u.actual_cost,0))::numeric end as forecast_fixed_cost
from bar_private.finance_months f left join bsum bs using(month_start) left join unbudgeted u using(month_start);
revoke all on bar_private.finance_fixed_forecast from public,anon,authenticated,service_role;

create view bar_private.finance_daily_stock_cost with (security_invoker=true) as
select business_day,
 case when count(*) filter(where movement_type='sale' and cost_ron is null)>0 then null::numeric else coalesce(sum(cost_ron) filter(where movement_type='sale'),0)::numeric end as sale_cost_ron,
 case when count(*) filter(where movement_type in ('protocol','staff','waste','adjustment') and cost_ron is null)>0 then null::numeric
 else coalesce(sum(cost_ron) filter(where movement_type in ('protocol','staff','waste','adjustment')),0)::numeric end as noncommercial_cost_ron,
 count(*) filter(where movement_type in ('protocol','staff','waste','adjustment')) as noncommercial_movements
from bar_private.stock_movement_daily_cost group by business_day;
revoke all on bar_private.finance_daily_stock_cost from public,anon,authenticated,service_role;

create view bar_private.finance_daily_result with (security_invoker=true) as
with days as (
 select f.*,g::date as business_day
 from bar_private.finance_months f
 cross join lateral generate_series(f.month_start::timestamp,least((f.month_start+interval '1 month - 1 day')::date,(clock_timestamp() at time zone 'Europe/Bucharest')::date-1)::timestamp,interval '1 day') g
), expenses as (
 select e.incurred_date,sum(e.cost_ron) filter(where c.behavior='variable') as variable_cost,
 sum(e.cost_ron) filter(where c.behavior in ('fixed','semi_variable')) as fixed_cost
 from bar_private.expense_entries e join bar_private.expense_categories c on c.id=e.category_id
 where e.status='confirmed' group by e.incurred_date
)
select d.month_start,d.business_day,s.import_id is not null as sales_covered,
 s.commercial_gross_ron,s.commercial_vat_ron,s.commercial_net_ron,s.cogs_ron,
 case when sc.business_day is null then 0::numeric else sc.noncommercial_cost_ron end as noncommercial_cost_ron,
 coalesce(e.variable_cost,0)::numeric as booked_variable_cost_ron,
 coalesce(e.fixed_cost,0)::numeric as booked_fixed_cost_ron,
 coalesce(d.expense_review_through>=d.business_day,false) as expenses_reviewed,
 case when d.tax_regime='unconfirmed' or d.tax_rate_pct is null then null::numeric
 when d.tax_regime='turnover' then s.commercial_net_ron*d.tax_rate_pct/100 else 0::numeric end as turnover_tax_estimate_ron,
 case when s.commercial_net_ron is null or s.cogs_ron is null or (sc.business_day is not null and sc.noncommercial_cost_ron is null)
 or d.tax_regime='unconfirmed' or d.tax_rate_pct is null then null::numeric
 else s.commercial_net_ron-s.cogs_ron-coalesce(e.variable_cost,0)-coalesce(sc.noncommercial_cost_ron,0)
 -case when d.tax_regime='turnover' then s.commercial_net_ron*d.tax_rate_pct/100 else 0 end end as reported_contribution_ron
from days d left join bar_private.sales_daily_summary s on s.business_day=d.business_day and s.scope_key='bar_all'
left join expenses e on e.incurred_date=d.business_day
left join bar_private.finance_daily_stock_cost sc on sc.business_day=d.business_day;
revoke all on bar_private.finance_daily_result from public,anon,authenticated,service_role;

create view bar_private.finance_monthly_dashboard with (security_invoker=true) as
with daily as (
 select month_start,count(*) as elapsed_days,count(*) filter(where sales_covered) as covered_days,
 count(*) filter(where sales_covered and commercial_net_ron is null) as unknown_vat_days,
 count(*) filter(where sales_covered and cogs_ron is null) as unknown_cogs_days,
 count(*) filter(where reported_contribution_ron is null) as unknown_contribution_days,
 count(*) filter(where not expenses_reviewed) as unreviewed_expense_days,
 sum(commercial_gross_ron) filter(where sales_covered) as gross_sales,
 case when count(*) filter(where sales_covered and commercial_net_ron is null)>0 then null::numeric else sum(commercial_net_ron) filter(where sales_covered) end as net_sales,
 case when count(*) filter(where sales_covered and cogs_ron is null)>0 then null::numeric else sum(cogs_ron) filter(where sales_covered) end as cogs,
 sum(booked_variable_cost_ron)::numeric as variable_cost,
 sum(booked_fixed_cost_ron)::numeric as fixed_booked,
 case when count(*) filter(where noncommercial_cost_ron is null)>0 then null::numeric else sum(noncommercial_cost_ron)::numeric end as noncommercial_cost,
 case when count(*) filter(where reported_contribution_ron is null)>0 then null::numeric else sum(reported_contribution_ron)::numeric end as contribution,
 max(business_day) filter(where sales_covered) as last_covered_day
 from bar_private.finance_daily_result group by month_start
), setup as (
 select f.*,ff.budget_cost,ff.forecast_fixed_cost,
 ((f.month_start+interval '1 month')::date-f.month_start) as calendar_days,
 case when f.status in ('approved','closed') and f.tax_regime<>'unconfirmed' and f.tax_rate_pct is not null then
 f.expected_net_to_gross_ratio*(1-(f.expected_cogs_pct_net+f.expected_variable_pct_net+f.expected_noncommercial_pct_net+case when f.tax_regime='turnover' then f.tax_rate_pct else 0 end)/100)
 else null::numeric end as planned_gross_contribution_rate,
 case when (select count(*) from bar_private.finance_operating_days od where od.month_start=f.month_start)=((f.month_start+interval '1 month')::date-f.month_start)
 then (select count(*) from bar_private.finance_operating_days od where od.month_start=f.month_start and od.planned_open and od.business_day>=(clock_timestamp() at time zone 'Europe/Bucharest')::date)
 else greatest(0,(f.month_start+interval '1 month')::date-greatest(f.month_start,(clock_timestamp() at time zone 'Europe/Bucharest')::date))::bigint end as remaining_days,
 case when (select count(*) from bar_private.finance_operating_days od where od.month_start=f.month_start)=((f.month_start+interval '1 month')::date-f.month_start) then 'planned_open_days' else 'calendar_days' end as remaining_day_basis
 from bar_private.finance_months f join bar_private.finance_fixed_forecast ff using(month_start)
), calc as (
 select s.*,coalesce(d.elapsed_days,0) as elapsed_days,coalesce(d.covered_days,0) as covered_days,
 coalesce(d.unknown_vat_days,0) as unknown_vat_days,coalesce(d.unknown_cogs_days,0) as unknown_cogs_days,coalesce(d.unreviewed_expense_days,0) as unreviewed_expense_days,
 d.gross_sales,d.net_sales,d.cogs,d.variable_cost,d.fixed_booked,d.noncommercial_cost,d.contribution,d.last_covered_day,
 coalesce(d.elapsed_days>0 and d.elapsed_days=d.covered_days and d.unknown_contribution_days=0 and d.unreviewed_expense_days=0,false) as elapsed_data_complete,
 case when s.planned_gross_contribution_rate>0 and s.forecast_fixed_cost is not null then s.forecast_fixed_cost/s.planned_gross_contribution_rate else null::numeric end as target_gross,
 case when d.elapsed_days>0 and d.elapsed_days=d.covered_days and d.unknown_contribution_days=0 and d.unreviewed_expense_days=0 and s.status in ('approved','closed') and s.forecast_fixed_cost is not null then greatest(s.forecast_fixed_cost-d.contribution,0) else null::numeric end as remaining_contribution
 from setup s left join daily d using(month_start)
)
select month_start,status,tax_regime,tax_rate_pct,budget_cost,forecast_fixed_cost,
 elapsed_days,covered_days,elapsed_days-covered_days as missing_days,unknown_vat_days,unknown_cogs_days,unreviewed_expense_days,elapsed_data_complete,last_covered_day,
 gross_sales as reported_gross_ron,net_sales as reported_net_ron,cogs as reported_cogs_ron,variable_cost as booked_variable_cost_ron,fixed_booked as booked_fixed_cost_ron,noncommercial_cost as noncommercial_cost_ron,
 contribution as reported_contribution_ron,planned_gross_contribution_rate,
 round(target_gross,2) as monthly_break_even_gross_ron,
 round(target_gross/planned_open_days,2) as planned_daily_open_target_ron,
 round(target_gross*7/calendar_days,2) as weekly_calendar_equivalent_ron,
 remaining_contribution as remaining_contribution_ron,
 case when planned_gross_contribution_rate>0 then round(remaining_contribution/planned_gross_contribution_rate,2) else null::numeric end as remaining_sales_gross_ron,
 remaining_days,remaining_day_basis,
 case when remaining_days>0 and planned_gross_contribution_rate>0 then round(remaining_contribution/planned_gross_contribution_rate/remaining_days,2) else null::numeric end as revised_daily_target_ron,
 case when elapsed_data_complete and status in ('approved','closed') and forecast_fixed_cost is not null then contribution>=forecast_fixed_cost else null::boolean end as break_even_reached,
 case when elapsed_data_complete and status in ('approved','closed') and contribution is not null and fixed_booked is not null then
 round(contribution-fixed_booked-case when tax_regime='profit' then greatest(contribution-fixed_booked,0)*tax_rate_pct/100 else 0 end,2) else null::numeric end as estimated_net_result_to_date_ron
from calc;
revoke all on bar_private.finance_monthly_dashboard from public,anon,authenticated,service_role;
comment on view bar_private.finance_monthly_dashboard is 'Managerial estimate, not tax return. Forecast fixed cost uses budget versus actual, not both. Missing sales, VAT, inventory cost or expense review prevents definitive break-even/profit. Tax regime requires accountant confirmation.';
