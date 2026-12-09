-- 008 · Financial controlling for the single Bar + Concessions profit center.
-- Deterministic, auditable calculations. Tax and VAT are managerial estimates allocated to the profit center,
-- not tax returns. Fiscal rules are used only after explicit validation.

create table bar_private.recurring_costs (
 id uuid primary key default gen_random_uuid(),
 category_id uuid not null references bar_private.cost_categories,
 name text not null check (length(btrim(name)) > 0),
 monthly_amount_net numeric(14,2) not null check (monthly_amount_net >= 0),
 vat_rate numeric(5,2) check (vat_rate between 0 and 100),
 valid_from date not null,
 valid_until date check (valid_until is null or valid_until > valid_from),
 created_by uuid not null references bar_private.members,
 created_at timestamptz not null default now()
);
comment on table bar_private.recurring_costs is 'Budgeted monthly costs (rent share, salaries, subscriptions). Used for break-even; actual costs come from cost_entries.';

create table bar_private.variable_cost_rates (
 id uuid primary key default gen_random_uuid(),
 category_id uuid not null references bar_private.cost_categories,
 percent_of_gross numeric(6,3) not null check (percent_of_gross between 0 and 100),
 valid_from date not null,
 valid_until date check (valid_until is null or valid_until > valid_from),
 created_by uuid not null references bar_private.members
);

create table bar_private.fiscal_rules (
 id uuid primary key default gen_random_uuid(),
 kind text not null check (kind in ('income_tax')),
 regime text not null check (regime in ('micro','profit')),
 rate_percent numeric(6,3) not null check (rate_percent between 0 and 100),
 valid_from date not null,
 valid_until date check (valid_until is null or valid_until > valid_from),
 note text,
 created_by uuid not null references bar_private.members,
 validated_by uuid references bar_private.members,
 validated_at timestamptz,
 exclude using gist (kind extensions.gist_text_ops with =, daterange(valid_from, valid_until, '[)') with &&)
);
comment on table bar_private.fiscal_rules is 'No defaults on purpose: rules must be entered and validated (with accounting) before taxes are estimated.';

create table bar_private.reserve_rules (
 id uuid primary key default gen_random_uuid(),
 name text not null check (length(btrim(name)) > 0),
 basis text not null check (basis in ('net_profit_percent','revenue_net_percent','fixed_monthly')),
 value numeric(14,2) not null check (value >= 0),
 priority integer not null default 100,
 valid_from date not null,
 valid_until date check (valid_until is null or valid_until > valid_from),
 created_by uuid not null references bar_private.members,
 check (basis = 'fixed_monthly' or value <= 100)
);

create table bar_private.monthly_targets (
 period_month date primary key check (period_month = date_trunc('month', period_month)::date),
 revenue_net_target numeric(14,2) check (revenue_net_target >= 0),
 cogs_percent_target numeric(5,2) check (cogs_percent_target between 0 and 100),
 operating_profit_target numeric(14,2),
 updated_by uuid not null references bar_private.members,
 updated_at timestamptz not null default now()
);

create function bar_private.validate_fiscal_rule(p_rule uuid, p_actor uuid) returns void
language plpgsql security invoker set search_path = pg_catalog as $$
begin
 perform bar_private.require_member(p_actor, array['finance']);
 update bar_private.fiscal_rules set validated_by=p_actor, validated_at=now() where id=p_rule and validated_by is null;
 if not found then raise exception 'Regulă inexistentă sau deja validată'; end if;
 perform bar_private.audit(p_actor,'fiscal_rule.validate','fiscal_rule',p_rule::text,'{}'::jsonb);
end $$;

create function bar_private.monthly_controlling(p_month date, p_actor uuid) returns jsonb
language plpgsql stable security invoker set search_path = pg_catalog as $$
declare m0 date := date_trunc('month', p_month)::date; m1 date := (date_trunc('month', p_month) + interval '1 month')::date;
        days int; rev_g numeric; rev_n numeric; out_vat numeric; cogs numeric; prot numeric; waste numeric; inv numeric;
        var_rate numeric; var_entries numeric; var_total numeric; fix_act numeric; fix_bud numeric; in_vat numeric;
        contrib numeric; ratio numeric; op numeric; fix_be numeric; be_net numeric; tax numeric; tax_status text; rule bar_private.fiscal_rules;
        pat numeric; res_total numeric := 0; reserves jsonb := '[]'::jsonb; r record; amt numeric; groups jsonb; quality jsonb; tgt bar_private.monthly_targets;
begin
 perform bar_private.require_member(p_actor, array['finance']);
 days := m1 - m0;

 select coalesce(sum(line_gross) filter (where sale_kind='commercial'),0), coalesce(sum(line_net) filter (where sale_kind='commercial'),0),
        coalesce(sum(line_vat),0), coalesce(sum(consumption_cost) filter (where sale_kind='commercial'),0),
        coalesce(sum(consumption_cost) filter (where sale_kind in ('protocol','staff')),0)
   into rev_g, rev_n, out_vat, cogs, prot
   from bar_private.sales_lines where business_date >= m0 and business_date < m1;

 select coalesce(jsonb_object_agg(g, jsonb_build_object('revenue_net',round(n,2),'cogs',round(c,2),
          'gross_margin',round(n-c,2),'cogs_percent',case when n>0 then round(100*c/n,1) end)),'{}'::jsonb)
   into groups
   from (select cat.analysis_group g, sum(s.line_net) n, sum(s.consumption_cost) c
           from bar_private.sales_lines s join bar_private.products p on p.id=s.product_id join bar_private.categories cat on cat.id=p.category_id
          where s.business_date >= m0 and s.business_date < m1 and s.sale_kind='commercial' group by cat.analysis_group) x;

 select coalesce(-sum(value_net) filter (where movement_type='waste'),0), coalesce(sum(value_net) filter (where movement_type='inventory'),0)
   into waste, inv
   from bar_private.stock_movements where bar_private.business_date(occurred_at) >= m0 and bar_private.business_date(occurred_at) < m1;

 select coalesce(sum(percent_of_gross),0) into var_rate from bar_private.variable_cost_rates
  where valid_from <= m0 and (valid_until is null or valid_until > m0);
 select coalesce(sum(e.amount_net) filter (where c.behavior='variable'),0), coalesce(sum(e.amount_net) filter (where c.behavior<>'variable'),0)
   into var_entries, fix_act
   from bar_private.cost_entries e join bar_private.cost_categories c on c.id=e.category_id where e.period_month=m0;
 select coalesce(sum(monthly_amount_net),0) into fix_bud from bar_private.recurring_costs
  where valid_from < m1 and (valid_until is null or valid_until > m0);
 var_total := round(rev_g*var_rate/100,2) + var_entries;

 select coalesce(sum(total_vat),0) into in_vat from bar_private.supplier_invoices
  where status in ('validated','received') and issue_date >= m0 and issue_date < m1;
 in_vat := in_vat + coalesce((select sum(vat_amount) from bar_private.cost_entries where period_month=m0 and source='manual' and vat_deductible),0);

 contrib := rev_n - cogs - var_total;
 ratio := case when rev_n > 0 then contrib/rev_n end;
 op := contrib - prot - waste + inv - fix_act;
 fix_be := case when fix_bud > 0 then fix_bud else fix_act end;
 be_net := case when ratio > 0 then round(fix_be/ratio,2) end;

 select * into rule from bar_private.fiscal_rules where kind='income_tax' and valid_from <= m0 and (valid_until is null or valid_until > m0);
 if rule.id is null then tax_status := 'lipsă regulă fiscală';
 elsif rule.validated_by is null then tax_status := 'regulă nevalidată';
 else
   tax_status := 'estimat ('||rule.regime||' '||rule.rate_percent||'%)';
   tax := round(case when rule.regime='micro' then rev_n else greatest(op,0) end * rule.rate_percent/100, 2);
 end if;
 pat := op - coalesce(tax,0);

 for r in select * from bar_private.reserve_rules where valid_from <= m0 and (valid_until is null or valid_until > m0) order by priority, name loop
   amt := round(case r.basis when 'net_profit_percent' then greatest(pat,0)*r.value/100
                             when 'revenue_net_percent' then rev_n*r.value/100 else r.value end, 2);
   res_total := res_total + amt;
   reserves := reserves || jsonb_build_array(jsonb_build_object('name',r.name,'basis',r.basis,'value',r.value,'amount',amt));
 end loop;

 select * into tgt from bar_private.monthly_targets where period_month=m0;
 quality := jsonb_build_object(
  'days_without_sales_import', (select count(*) from generate_series(m0, least(m1-1, current_date-1), interval '1 day') d
                                 where not exists (select 1 from bar_private.sales_import_batches b where b.status='posted' and d::date between b.period_from and b.period_to)),
  'pending_sales_imports', (select count(*) from bar_private.sales_import_batches where status in ('staged','validated') and period_from < m1 and period_to >= m0),
  'draft_invoices', (select count(*) from bar_private.supplier_invoices where status='draft'),
  'unposted_receipts', (select count(*) from bar_private.goods_receipts where status='draft'),
  'negative_stock_items', (select count(*) from bar_private.stock_balances where quantity_base < 0),
  'tax_status', tax_status);

 return jsonb_build_object(
  'month', m0, 'days', days,
  'revenue', jsonb_build_object('gross', round(rev_g,2), 'net', round(rev_n,2), 'by_group', groups),
  'cogs', round(cogs,2), 'cogs_percent', case when rev_n>0 then round(100*cogs/rev_n,1) end,
  'gross_profit', round(rev_n-cogs,2),
  'variable_costs', jsonb_build_object('rate_percent', var_rate, 'from_rates', round(rev_g*var_rate/100,2), 'entries', round(var_entries,2), 'total', round(var_total,2)),
  'contribution_margin', round(contrib,2), 'contribution_ratio', round(ratio,4),
  'protocol_staff_cost', round(prot,2), 'waste_cost', round(waste,2), 'inventory_variance', round(inv,2),
  'fixed_costs', jsonb_build_object('actual', round(fix_act,2), 'budget', round(fix_bud,2)),
  'operating_profit', round(op,2),
  'operating_profit_budget_fixed', round(op + fix_act - fix_bud,2),
  'income_tax', jsonb_build_object('amount', tax, 'status', tax_status),
  'profit_after_tax', case when tax is not null then round(pat,2) end,
  'reserves', jsonb_build_object('total', res_total, 'items', reserves),
  'available_after_reserves', case when tax is not null then round(pat - res_total,2) end,
  'break_even', jsonb_build_object('fixed_basis', round(fix_be,2), 'revenue_net', be_net,
       'revenue_gross', case when be_net is not null and rev_n > 0 then round(be_net*rev_g/rev_n,2) end,
       'revenue_net_per_day', case when be_net is not null then round(be_net/days,2) end,
       'margin_of_safety_net', case when be_net is not null then round(rev_n-be_net,2) end),
  'vat_estimate', jsonb_build_object('output', round(out_vat,2), 'input', round(in_vat,2), 'balance', round(out_vat-in_vat,2)),
  'targets', case when tgt.period_month is null then null else jsonb_build_object('revenue_net', tgt.revenue_net_target,
       'cogs_percent', tgt.cogs_percent_target, 'operating_profit', tgt.operating_profit_target) end,
  'data_quality', quality);
end $$;

-- Theoretical margin per product: current catalog price vs recipe valued at current WAC.
create function bar_private.product_margins(p_at timestamptz default now())
returns table(product_id uuid, sku text, name text, analysis_group text, price_gross numeric, vat_rate numeric, price_net numeric,
              recipe_version integer, recipe_cost numeric, margin_net numeric, cost_percent numeric, missing_cost boolean)
language sql stable security invoker set search_path = pg_catalog as $$
 select p.id, p.sku, p.name, c.analysis_group, pr.gross_ron, pr.vat_rate,
        round(pr.gross_ron/(1+coalesce(pr.vat_rate,0)/100),4), rv.version_no,
        round(coalesce(rc.cost,0),4),
        round(pr.gross_ron/(1+coalesce(pr.vat_rate,0)/100) - coalesce(rc.cost,0),4),
        case when pr.gross_ron > 0 then round(100*coalesce(rc.cost,0)/(pr.gross_ron/(1+coalesce(pr.vat_rate,0)/100)),1) end,
        coalesce(rc.missing,true)
   from bar_private.products p
   join bar_private.categories c on c.id=p.category_id
   left join bar_private.product_prices pr on pr.product_id=p.id and pr.price_kind='standard' and pr.valid_from<=p_at and (pr.valid_until is null or pr.valid_until>p_at)
   left join bar_private.recipe_versions rv on rv.id = bar_private.recipe_at(p.id, p_at)
   left join lateral (select sum(l.quantity_base*coalesce(b.avg_unit_cost,0)) cost, bool_or(coalesce(b.avg_unit_cost,0)=0) missing
                        from bar_private.recipe_lines l left join bar_private.stock_balances b on b.stock_item_id=l.stock_item_id
                       where l.recipe_id=rv.id) rc on true
  where p.active
  order by c.analysis_group, p.name;
$$;

do $$ declare t record; begin
 for t in select tablename from pg_tables where schemaname='bar_private' loop
   execute format('alter table bar_private.%I enable row level security', t.tablename);
 end loop;
end $$;
revoke all on all tables in schema bar_private from public, anon, authenticated, service_role;
revoke all on all sequences in schema bar_private from public, anon, authenticated, service_role;
revoke all on all functions in schema bar_private from public, anon, authenticated, service_role;
