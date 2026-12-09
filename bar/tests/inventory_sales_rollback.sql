-- Integration test. All writes are rolled back in a subtransaction.
do $qa$
declare
 v_actor uuid:=gen_random_uuid(); v_cat uuid:=gen_random_uuid(); v_item uuid:=gen_random_uuid(); v_zero uuid:=gen_random_uuid(); v_unknown uuid:=gen_random_uuid();
 v_product uuid:=gen_random_uuid(); v_recipe uuid:=gen_random_uuid(); v_count uuid:=gen_random_uuid(); v_supplier uuid:=gen_random_uuid();
 v_invdoc uuid:=gen_random_uuid(); v_invoice uuid:=gen_random_uuid(); v_il uuid:=gen_random_uuid(); v_r1 uuid:=gen_random_uuid(); v_r2 uuid:=gen_random_uuid(); v_r3 uuid:=gen_random_uuid();
 v_doc1 uuid:=gen_random_uuid(); v_doc2 uuid:=gen_random_uuid(); v_doc3 uuid:=gen_random_uuid();
 v_imp1 uuid:=gen_random_uuid(); v_imp2 uuid:=gen_random_uuid(); v_correct uuid:=gen_random_uuid(); v_empty uuid:=gen_random_uuid();
 v_day date:=(clock_timestamp() at time zone 'Europe/Bucharest')::date-3;
 v_n integer; v_qty numeric; v_value numeric; v_cost numeric; v_status text; v_current uuid; v_flag boolean;
begin
 begin
 insert into bar_private.members(id,email,google_subject,display_name,role,active) values(v_actor,'qa-'||v_actor||'@example.invalid','qa-'||v_actor,'Synthetic rollback test','admin',true);
 insert into bar_private.categories(id,code,name) values(v_cat,'qa-'||v_cat,'Synthetic QA');
 insert into bar_private.stock_items(id,sku,name,dimension,base_unit) values
 (v_item,'qa-'||v_item,'Test ingredient','mass','g'),
 (v_zero,'qa-'||v_zero,'Test zero opening','count','pcs'),
 (v_unknown,'qa-'||v_unknown,'Test unknown cost','count','pcs');
 insert into bar_private.products(id,sku,name,category_id,active,kind) values(v_product,'qa-'||v_product,'Test drink',v_cat,true,'prepared');
 insert into bar_private.recipe_versions(id,product_id,version_no,status,source_ref) values(v_recipe,v_product,1,'draft','synthetic QA');
 insert into bar_private.recipe_lines(recipe_id,stock_item_id,quantity_base) values(v_recipe,v_item,10);
 update bar_private.recipe_versions set status='published',valid_from=v_day::timestamp at time zone 'Europe/Bucharest' where id=v_recipe;
 insert into bar_private.stock_counts(id,counted_at,counted_by,count_kind) values(v_count,(v_day::timestamp+interval '8 hours') at time zone 'Europe/Bucharest',v_actor,'opening');
 insert into bar_private.stock_count_lines(count_id,stock_item_id,counted_quantity,opening_value_ron,opening_cost_evidence)
 values(v_count,v_item,100,100,'Synthetic cost'),(v_count,v_zero,0,null,null),(v_count,v_unknown,10,null,null);
 if bar_private.post_opening_count(v_count,v_day,v_actor)<>3 then raise exception 'QA opening count'; end if;
 if bar_private.post_opening_count(v_count,v_day,v_actor)<>0 then raise exception 'QA opening idempotency'; end if;
 select closing_quantity,closing_value_ron,status into v_qty,v_value,v_status from bar_private.stock_daily_valuation where stock_item_id=v_zero and business_day=v_day;
 if (v_qty,v_value,v_status) is distinct from (0::numeric,0::numeric,'valued'::text) then raise exception 'QA zero opening'; end if;
 select closing_value_ron,status into v_value,v_status from bar_private.stock_daily_valuation where stock_item_id=v_unknown and business_day=v_day;
 if v_value is not null or v_status is distinct from 'unvalued' then raise exception 'QA unknown opening value'; end if;
 insert into bar_private.source_documents(id,sha256,private_object_ref,media_type,uploaded_by)
 select x,md5(x::text)||md5('qa'||x::text),'qa://'||x,'text/csv',v_actor from unnest(array[v_invdoc,v_doc1,v_doc2,v_doc3]) x;
 insert into bar_private.sales_imports(id,document_id,provider,period_start,period_end,scope_key,granularity,uploaded_by)
 values(v_imp1,v_doc1,'qa',v_day,v_day,'bar_all','daily_product',v_actor);
 insert into bar_private.sales_import_days(import_id,business_day,commercial_gross_control_ron,commercial_vat_control_ron) values(v_imp1,v_day,145.20,25.20);
 insert into bar_private.sales_import_rows(import_id,row_no,business_day,product_id,quantity,gross_ron,vat_ron,classification,stock_effect,consumption_day)
 values(v_imp1,1,v_day,v_product,12,145.20,25.20,'commercial','consume',v_day);
 if bar_private.approve_sales_import(v_imp1,v_actor,false,null)<>1 then raise exception 'QA sales approval'; end if;
 if bar_private.post_sales_day(v_imp1,v_day,v_actor)<>1 then raise exception 'QA first posting'; end if;
 if bar_private.post_sales_day(v_imp1,v_day,v_actor)<>0 then raise exception 'QA sales idempotency'; end if;
 select closing_quantity,cost_out_ron,status into v_qty,v_cost,v_status from bar_private.stock_daily_valuation where stock_item_id=v_item and business_day=v_day;
 if v_qty is distinct from -20::numeric or v_cost is not null or v_status is distinct from 'negative_stock' then raise exception 'QA negative stock before late receipt'; end if;
 insert into bar_private.suppliers(id,legal_name,tax_id_normalized) values(v_supplier,'Synthetic supplier','QA'||v_supplier);
 insert into bar_private.purchase_invoices(id,supplier_id,document_id,invoice_number,invoice_date,net_total,tax_total,gross_total)
 values(v_invoice,v_supplier,v_invdoc,'QA'||v_invoice,v_day,200,42,242);
 insert into bar_private.purchase_invoice_lines(id,invoice_id,line_no,description,stock_item_id,quantity_document,unit_document,quantity_base,net_amount,tax_amount,vat_rate,recoverable_tax_amount,line_kind)
 values(v_il,v_invoice,1,'Synthetic ingredient',v_item,100,'g',100,200,42,21,42,'stock');
 if bar_private.validate_purchase_invoice(v_invoice,v_actor)<>1 then raise exception 'QA invoice validation'; end if;
 begin
 update bar_private.purchase_invoice_lines set net_amount=1 where id=v_il;
 raise exception 'QA invoice mutation not blocked';
 exception when raise_exception then if sqlerrm not like 'Only draft invoice lines%' then raise; end if; end;
 insert into bar_private.receipts(id,invoice_id,received_at) values
 (v_r1,v_invoice,(v_day::timestamp+interval '10 hours') at time zone 'Europe/Bucharest'),
 (v_r2,v_invoice,(v_day::timestamp+interval '14 hours') at time zone 'Europe/Bucharest'),
 (v_r3,v_invoice,(v_day::timestamp+interval '15 hours') at time zone 'Europe/Bucharest');
 insert into bar_private.receipt_lines(receipt_id,invoice_line_id,quantity_base) values(v_r1,v_il,40),(v_r2,v_il,60),(v_r3,v_il,1);
 if bar_private.post_receipt(v_r1,v_actor)<>1 or bar_private.post_receipt(v_r1,v_actor)<>0 then raise exception 'QA receipt idempotency'; end if;
 if bar_private.post_receipt(v_r2,v_actor)<>1 then raise exception 'QA second partial receipt'; end if;
 begin
 perform bar_private.post_receipt(v_r3,v_actor);
 raise exception 'QA excess receipt not blocked';
 exception when raise_exception then if sqlerrm<>'Receipt exceeds invoiced quantity' then raise; end if; end;
 select closing_quantity,closing_value_ron,cost_out_ron,status into v_qty,v_value,v_cost,v_status from bar_private.stock_daily_valuation where stock_item_id=v_item and business_day=v_day;
 if (v_qty,v_value,v_cost,v_status) is distinct from (80::numeric,120::numeric,180::numeric,'valued'::text) then raise exception 'QA late receipt valuation: qty %, value %, cost %, status %',v_qty,v_value,v_cost,v_status; end if;
 select cogs_ron into v_cost from bar_private.sales_daily_summary where business_day=v_day and import_id=v_imp1;
 if v_cost is distinct from 180::numeric then raise exception 'QA sales summary cost %',v_cost; end if;
 insert into bar_private.sales_imports(id,document_id,provider,period_start,period_end,scope_key,granularity,uploaded_by)
 values(v_imp2,v_doc2,'qa',v_day+1,v_day+1,'bar_all','daily_product',v_actor);
 insert into bar_private.sales_import_days(import_id,business_day,commercial_gross_control_ron,commercial_vat_control_ron) values(v_imp2,v_day+1,24.20,4.20);
 insert into bar_private.sales_import_rows(import_id,row_no,business_day,product_id,quantity,gross_ron,vat_ron,classification,stock_effect,consumption_day)
 values(v_imp2,1,v_day+1,v_product,2,24.20,4.20,'commercial','consume',v_day+1);
 perform bar_private.approve_sales_import(v_imp2,v_actor,false,null);
 perform bar_private.post_sales_day(v_imp2,v_day+1,v_actor);
 select quantity,inventory_value_ron into v_qty,v_value from bar_private.stock_balance where stock_item_id=v_item;
 if (v_qty,v_value) is distinct from (60::numeric,90::numeric) then raise exception 'QA subsequent balance'; end if;
 insert into bar_private.sales_imports(id,document_id,provider,period_start,period_end,scope_key,granularity,uploaded_by,revision_no,supersedes_import_id)
 values(v_correct,v_doc1,'qa',v_day,v_day,'bar_all','daily_product',v_actor,2,v_imp1);
 insert into bar_private.sales_import_days(import_id,business_day,commercial_gross_control_ron,commercial_vat_control_ron) values(v_correct,v_day,121,21);
 insert into bar_private.sales_import_rows(import_id,row_no,business_day,product_id,quantity,gross_ron,vat_ron,classification,stock_effect,consumption_day)
 values(v_correct,1,v_day,v_product,10,121,21,'commercial','consume',v_day);
 begin
 perform bar_private.approve_sales_import(v_correct,v_actor,false,null);
 raise exception 'QA duplicate approval not blocked';
 exception when raise_exception then if sqlerrm<>'Day already approved; explicit replacement reason required' then raise; end if; end;
 if bar_private.approve_sales_import(v_correct,v_actor,true,'Synthetic corrected report')<>1 then raise exception 'QA corrected approval'; end if;
 if bar_private.post_sales_day(v_correct,v_day,v_actor)<>1 then raise exception 'QA corrected stock posting'; end if;
 select import_id into v_current from bar_private.sales_day_coverage where business_day=v_day and scope_key='bar_all';
 if v_current is distinct from v_correct then raise exception 'QA coverage replacement'; end if;
 select quantity,inventory_value_ron into v_qty,v_value from bar_private.stock_balance where stock_item_id=v_item;
 if (v_qty,v_value) is distinct from (80::numeric,120::numeric) then raise exception 'QA corrected replay: qty %, value %',v_qty,v_value; end if;
 select cogs_ron into v_cost from bar_private.sales_daily_summary where business_day=v_day and import_id=v_correct;
 if v_cost is distinct from 150::numeric then raise exception 'QA corrected COGS %',v_cost; end if;
 select cogs_ron into v_cost from bar_private.sales_daily_summary where business_day=v_day+1 and import_id=v_imp2;
 if v_cost is distinct from 30::numeric then raise exception 'QA following-day recalculation %',v_cost; end if;
 insert into bar_private.sales_imports(id,document_id,provider,period_start,period_end,scope_key,granularity,uploaded_by)
 values(v_empty,v_doc3,'qa',v_day+2,v_day+2,'bar_all','daily_product',v_actor);
 insert into bar_private.sales_import_days(import_id,business_day,declared_zero,commercial_gross_control_ron,commercial_vat_control_ron) values(v_empty,v_day+2,true,0,0);
 perform bar_private.approve_sales_import(v_empty,v_actor,false,null);
 perform bar_private.post_sales_day(v_empty,v_day+2,v_actor);
 select stock_posted,cogs_ron into v_flag,v_cost from bar_private.sales_daily_summary where import_id=v_empty;
 if v_flag is distinct from true or v_cost is distinct from 0::numeric then raise exception 'QA declared zero day'; end if;
 begin
 perform bar_private.post_sales_day(v_empty,v_day+2,gen_random_uuid());
 raise exception 'QA unauthorized posting not blocked';
 exception when raise_exception then if sqlerrm<>'Unauthorized actor' then raise; end if; end;
 begin
 update bar_private.stock_movements set reason='QA mutated' where stock_item_id=v_item;
 raise exception 'QA ledger mutation not blocked';
 exception when raise_exception then if sqlerrm not like 'Stock ledger is append-only%' then raise; end if; end;
 raise exception using errcode='P9876',message='ALL_QA_ASSERTIONS_PASSED_ROLLBACK';
 exception when sqlstate 'P9876' then
 if sqlerrm<>'ALL_QA_ASSERTIONS_PASSED_ROLLBACK' then raise; end if;
 end;
end
$qa$;