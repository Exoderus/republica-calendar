-- Internal receipt posting, not exposed to browser/API roles.
-- Serializes posting by invoice and item; supports partial deliveries.
create function bar_private.post_receipt(p_receipt uuid,p_actor uuid) returns integer
language plpgsql security invoker set search_path=pg_catalog as $$
declare r bar_private.receipts%rowtype; i bar_private.purchase_invoices%rowtype; l record; prior_qty numeric; prior_cost numeric; expected_cost numeric; n integer:=0;
begin
 perform 1 from bar_private.members where id=p_actor and active and role in ('admin','finance','operations') for share;
 if not found then raise exception 'Inactive or unauthorized actor'; end if;
 select * into r from bar_private.receipts where id=p_receipt for update;
 if not found then raise exception 'Receipt not found'; end if;
 if r.status='posted' then return 0; end if;
 if r.status<>'draft' then raise exception 'Receipt not draft'; end if;
 select * into i from bar_private.purchase_invoices where id=r.invoice_id for update;
 if i.status is distinct from 'validated' then raise exception 'Invoice not validated'; end if;
 if r.received_at>clock_timestamp() then raise exception 'Future receipt'; end if;
 if not exists(select 1 from bar_private.receipt_lines where receipt_id=r.id) then raise exception 'Empty receipt'; end if;
 -- Lock all referenced stock items in a consistent order.
 perform s.id from bar_private.stock_items s where s.id in (
 select il.stock_item_id from bar_private.receipt_lines rl join bar_private.purchase_invoice_lines il on il.id=rl.invoice_line_id where rl.receipt_id=r.id
 ) order by s.id for update;
 for l in select rl.id as receipt_line_id,rl.quantity_base as received_qty,il.id as invoice_line_id,
 il.invoice_id,il.stock_item_id,il.quantity_base as invoice_qty,il.net_amount,il.tax_amount,il.recoverable_tax_amount
 from bar_private.receipt_lines rl join bar_private.purchase_invoice_lines il on il.id=rl.invoice_line_id
 where rl.receipt_id=r.id order by il.stock_item_id,rl.id for update of rl,il
 loop
 if l.invoice_id<>i.id or l.stock_item_id is null or l.invoice_qty is null or l.invoice_qty<=0
 or l.net_amount<0 or l.tax_amount<0 or l.recoverable_tax_amount is null
 or l.recoverable_tax_amount<0 or l.recoverable_tax_amount>l.tax_amount then raise exception 'Unvalidated stock line or tax allocation'; end if;
 if not exists(select 1 from bar_private.stock_items where id=l.stock_item_id and active) then raise exception 'Inactive stock item'; end if;
 if exists(select 1 from bar_private.stock_movements where stock_item_id=l.stock_item_id and effective_at>r.received_at) then raise exception 'Backdated receipt requires controlled valuation replay'; end if;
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
 insert into bar_private.audit_log(member_id,action,entity_type,entity_id,details) values(p_actor,'receipt.post','receipt',r.id::text,jsonb_build_object('line_count',n));
 return n;
end $$;
revoke all on function bar_private.post_receipt(uuid,uuid) from public,anon,authenticated,service_role;
create view bar_private.stock_weighted_cost with (security_invoker=true) as
 select stock_item_id,quantity,inventory_value_ron,
 case when quantity>0 and inventory_value_ron>=0 then inventory_value_ron/quantity else null end as cost_per_base_unit
 from bar_private.stock_balance;
revoke all on bar_private.stock_weighted_cost from public,anon,authenticated,service_role;
comment on function bar_private.post_receipt(uuid,uuid) is 'Internal only. Trusted backend must bind actor from verified identity and validate invoice totals before approval. Corrections, opening inventory and sale valuation not yet enabled.';
