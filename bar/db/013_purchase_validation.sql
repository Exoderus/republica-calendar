-- Invoice and receipt validation for the daily inventory projection.
alter table bar_private.purchase_invoice_lines add column line_kind text not null default 'unclassified' check(line_kind in ('unclassified','stock','expense','deposit','discount','stock_return'));
alter table bar_private.receipt_lines alter column inventory_cost_ron drop not null;
create unique index purchase_invoice_normalized_year_uq on bar_private.purchase_invoices(supplier_id,upper(regexp_replace(btrim(invoice_number),'[[:space:]]+','','g')),extract(year from invoice_date));
create function bar_private.guard_invoice_header() returns trigger
language plpgsql security invoker set search_path=pg_catalog as $$
begin
 if old.status<>'draft' then raise exception 'Validated invoice is immutable; correction document required'; end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
create trigger purchase_invoices_guard before update or delete on bar_private.purchase_invoices for each row execute function bar_private.guard_invoice_header();
create function bar_private.guard_invoice_line() returns trigger
language plpgsql security invoker set search_path=pg_catalog as $$
declare iid uuid; s text;
begin
 if tg_op='UPDATE' and new.invoice_id<>old.invoice_id then raise exception 'Cannot move invoice line'; end if;
 if tg_op='DELETE' then iid:=old.invoice_id; else iid:=new.invoice_id; end if;
 select status into s from bar_private.purchase_invoices where id=iid for update;
 if s is distinct from 'draft' then raise exception 'Only draft invoice lines may be edited'; end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
create trigger purchase_invoice_lines_guard before insert or update or delete on bar_private.purchase_invoice_lines for each row execute function bar_private.guard_invoice_line();

create function bar_private.validate_purchase_invoice(p_invoice uuid,p_actor uuid) returns integer
language plpgsql security invoker set search_path=pg_catalog as $$
declare i bar_private.purchase_invoices%rowtype; n integer; net numeric; tax numeric;
begin
 perform 1 from bar_private.members where id=p_actor and active and role in ('admin','finance') for share;
 if not found then raise exception 'Unauthorized actor'; end if;
 select * into i from bar_private.purchase_invoices where id=p_invoice for update;
 if not found then raise exception 'Invoice not found'; end if;
 if i.status='validated' then return 0; end if;
 if i.status<>'draft' or i.invoice_date>(clock_timestamp() at time zone 'Europe/Bucharest')::date then raise exception 'Invalid invoice status/date'; end if;
 select count(*),sum(net_amount),sum(tax_amount) into n,net,tax from bar_private.purchase_invoice_lines where invoice_id=i.id;
 if n=0 or net is distinct from i.net_total or tax is distinct from i.tax_total then raise exception 'Invoice line totals do not reconcile'; end if;
 if exists(select 1 from bar_private.purchase_invoice_lines l where l.invoice_id=i.id and (
 l.line_kind='unclassified'
 or l.recoverable_tax_amount is null
 or l.recoverable_tax_amount<least(l.tax_amount,0)
 or l.recoverable_tax_amount>greatest(l.tax_amount,0)
 or (l.line_kind='stock' and (l.stock_item_id is null or l.quantity_base is null or l.quantity_base<=0 or l.quantity_document<=0 or l.net_amount<0 or l.tax_amount<0))
 or (l.line_kind='stock_return' and (l.stock_item_id is null or l.quantity_base is null or l.quantity_base>=0 or l.quantity_document>=0))
 or (l.line_kind not in ('stock','stock_return') and (l.stock_item_id is not null or l.quantity_base is not null))
 )) then raise exception 'Unclassified line, invalid VAT recovery or stock mapping'; end if;
 update bar_private.purchase_invoices set status='validated',validated_by=p_actor,validated_at=clock_timestamp() where id=i.id;
 insert into bar_private.audit_log(member_id,action,entity_type,entity_id,details) values(p_actor,'invoice.validate','purchase_invoice',i.id::text,jsonb_build_object('lines',n));
 return n;
end $$;

create function bar_private.guard_receipt_header() returns trigger
language plpgsql security invoker set search_path=pg_catalog as $$
begin
 if old.status<>'draft' then raise exception 'Posted receipt is immutable; correction workflow required'; end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
create trigger receipts_guard before update or delete on bar_private.receipts for each row execute function bar_private.guard_receipt_header();
create function bar_private.guard_receipt_line() returns trigger
language plpgsql security invoker set search_path=pg_catalog as $$
declare rid uuid; r bar_private.receipts%rowtype;
begin
 if tg_op='UPDATE' and new.receipt_id<>old.receipt_id then raise exception 'Cannot move receipt line'; end if;
 if tg_op='DELETE' then rid:=old.receipt_id; else rid:=new.receipt_id; end if;
 select * into r from bar_private.receipts where id=rid for update;
 if not found or r.status<>'draft' then raise exception 'Only draft receipt lines may be edited'; end if;
 if tg_op='DELETE' then return old; end if;
 if not exists(select 1 from bar_private.purchase_invoice_lines where id=new.invoice_line_id and invoice_id=r.invoice_id) then raise exception 'Receipt line belongs to a different invoice'; end if;
 return new;
end $$;
create trigger receipt_lines_guard before insert or update or delete on bar_private.receipt_lines for each row execute function bar_private.guard_receipt_line();

create or replace function bar_private.post_receipt(p_receipt uuid,p_actor uuid) returns integer
language plpgsql security invoker set search_path=pg_catalog as $$
declare r bar_private.receipts%rowtype; i bar_private.purchase_invoices%rowtype; l record; prior_qty numeric; prior_cost numeric; expected_cost numeric; n integer:=0; business_day date;
begin
 perform 1 from bar_private.members where id=p_actor and active and role in ('admin','finance','operations') for share;
 if not found then raise exception 'Inactive or unauthorized actor'; end if;
 perform pg_advisory_xact_lock(1963,701);
 select * into r from bar_private.receipts where id=p_receipt for update;
 if not found then raise exception 'Receipt not found'; end if;
 if r.status='posted' then return 0; end if;
 if r.status<>'draft' then raise exception 'Receipt not draft'; end if;
 select * into i from bar_private.purchase_invoices where id=r.invoice_id for update;
 if i.status is distinct from 'validated' then raise exception 'Invoice not validated'; end if;
 if r.received_at>clock_timestamp() then raise exception 'Future receipt'; end if;
 business_day:=(r.received_at at time zone 'Europe/Bucharest')::date;
 if not exists(select 1 from bar_private.receipt_lines where receipt_id=r.id) then raise exception 'Empty receipt'; end if;
 perform s.id from bar_private.stock_items s where s.id in (
 select il.stock_item_id from bar_private.receipt_lines rl join bar_private.purchase_invoice_lines il on il.id=rl.invoice_line_id where rl.receipt_id=r.id
 ) order by s.id for update;
 for l in select rl.id as receipt_line_id,rl.quantity_base as received_qty,il.id as invoice_line_id,
 il.invoice_id,il.line_kind,il.stock_item_id,il.quantity_base as invoice_qty,il.net_amount,il.tax_amount,il.recoverable_tax_amount
 from bar_private.receipt_lines rl join bar_private.purchase_invoice_lines il on il.id=rl.invoice_line_id
 where rl.receipt_id=r.id order by il.stock_item_id,rl.id for update of rl,il
 loop
 if l.invoice_id<>i.id or l.line_kind<>'stock' or l.stock_item_id is null or l.invoice_qty is null or l.invoice_qty<=0
 or l.net_amount<0 or l.tax_amount<0 or l.recoverable_tax_amount is null
 or l.recoverable_tax_amount<0 or l.recoverable_tax_amount>l.tax_amount then raise exception 'Unvalidated stock line or tax allocation'; end if;
 if not exists(select 1 from bar_private.stock_items where id=l.stock_item_id and active) then raise exception 'Inactive stock item'; end if;
 if not exists(select 1 from bar_private.stock_openings o where o.stock_item_id=l.stock_item_id and o.effective_day<=business_day) then raise exception 'Receipt precedes verified opening inventory'; end if;
 select coalesce(sum(rl.quantity_base),0),coalesce(sum(rl.inventory_cost_ron),0) into prior_qty,prior_cost
 from bar_private.receipt_lines rl join bar_private.receipts rr on rr.id=rl.receipt_id
 where rl.invoice_line_id=l.invoice_line_id and rr.status='posted';
 if prior_qty+l.received_qty>l.invoice_qty then raise exception 'Receipt exceeds invoiced quantity'; end if;
 expected_cost:=round((l.net_amount+l.tax_amount-l.recoverable_tax_amount)*(prior_qty+l.received_qty)/l.invoice_qty,2)-prior_cost;
 if expected_cost<0 then raise exception 'Invalid allocated receipt cost'; end if;
 update bar_private.receipt_lines set inventory_cost_ron=expected_cost where id=l.receipt_line_id;
 insert into bar_private.stock_movements(stock_item_id,effective_at,movement_type,quantity_delta,value_delta_ron,source_key,receipt_line_id,actor_id,reason)
 values(l.stock_item_id,r.received_at,'receipt',l.received_qty,expected_cost,'receipt:'||l.receipt_line_id,l.receipt_line_id,p_actor,'Confirmed receipt');
 n:=n+1;
 end loop;
 update bar_private.receipts set status='posted',confirmed_by=p_actor,confirmed_at=clock_timestamp() where id=r.id;
 insert into bar_private.audit_log(member_id,action,entity_type,entity_id,details) values(p_actor,'receipt.post','receipt',r.id::text,jsonb_build_object('line_count',n,'day',business_day));
 return n;
end $$;
revoke all on function bar_private.guard_invoice_header(),bar_private.guard_invoice_line(),bar_private.validate_purchase_invoice(uuid,uuid),bar_private.guard_receipt_header(),bar_private.guard_receipt_line(),bar_private.post_receipt(uuid,uuid) from public,anon,authenticated,service_role;
comment on function bar_private.post_receipt(uuid,uuid) is 'Internal receipt posting; permits late receipt entry after opening because daily valuation is replayed. No operational grants before authenticated backend tests.';
