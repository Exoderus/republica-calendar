do $$
declare a uuid; m date:=date_trunc('month',current_date)::date; b uuid; c uuid; e uuid; v record;
begin
 begin
 insert into bar_private.members(email,google_subject,display_name,role,active) values('finance-test@example.invalid','synthetic-finance-test','Rollback test','admin',true) returning id into a;
 insert into bar_private.finance_months(month_start,planned_open_days,expected_net_to_gross_ratio,expected_cogs_pct_net,expected_variable_pct_net,expected_noncommercial_pct_net,tax_regime,tax_rate_pct,tax_note) values(m,25,.8,25,5,0,'turnover',5,'Synthetic test only');
 select id into c from bar_private.expense_categories where code='rent';
 insert into bar_private.expense_budget_lines(month_start,category_id,label,planned_cost_ron,basis,basis_note) values(m,c,'Test rent',3000,'estimate','Synthetic') returning id into b;
 perform bar_private.approve_finance_month(m,a);
 select * into v from bar_private.finance_monthly_dashboard where month_start=m;
 if v.monthly_break_even_gross_ron is distinct from 5769.23 or v.elapsed_data_complete or v.remaining_sales_gross_ron is not null then raise exception 'Initial finance test failed'; end if;
 insert into bar_private.expense_entries(category_id,budget_line_id,incurred_date,label,net_ron,vat_ron,recoverable_vat_ron,allocation_pct,allocation_note,source_kind,source_ref,created_by) values(c,b,m,'Test expense',1000,210,210,50,'Synthetic split','manual','test-1',a) returning id into e;
 perform bar_private.confirm_expense(e,a);
 select * into v from bar_private.finance_fixed_forecast where month_start=m;
 if v.booked_fixed_cost is distinct from 500 or v.forecast_fixed_cost is distinct from 3000 then raise exception 'Allocation/double count test failed'; end if;
 raise exception using errcode='ZX001',message='rollback success';
 exception when sqlstate 'ZX001' then null;
 end;
end $$;