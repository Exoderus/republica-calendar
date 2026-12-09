-- Scenario tests for Republica | Bar database (migrations 001–008). Fictitious data only.
\set QUIET on
create schema t;
create function t.ok(c boolean, label text) returns void language plpgsql as $$
begin if c is not true then raise exception 'FAIL: %', label; end if; raise notice 'PASS %', label; end $$;
create function t.fails(q text, pattern text, label text) returns void language plpgsql as $$
begin
 begin execute q; exception when others then
   if sqlerrm ilike '%'||pattern||'%' then raise notice 'PASS %', label; return; end if;
   raise exception 'FAIL: % — unexpected error: %', label, sqlerrm;
 end;
 raise exception 'FAIL: % — no error', label;
end $$;
create table t.ids(k text primary key, v uuid);
create function t.id(k text) returns uuid language sql as $$ select v from t.ids where k=$1 $$;
set client_min_messages = notice;

-- Members --------------------------------------------------------------------------------------------
insert into bar_private.members(id,email,google_subject,display_name,role,active) values
 ('00000000-0000-0000-0000-000000000001','admin@example.test','g1','Admin','admin',true),
 ('00000000-0000-0000-0000-000000000002','fin@example.test','g2','Finance','finance',true),
 ('00000000-0000-0000-0000-000000000003','ops@example.test','g3','Operations','operations',true),
 ('00000000-0000-0000-0000-000000000004','off@example.test',null,'Inactive','operations',false);
\set ADM '''00000000-0000-0000-0000-000000000001'''
\set FIN '''00000000-0000-0000-0000-000000000002'''
\set OPS '''00000000-0000-0000-0000-000000000003'''
\set OFF '''00000000-0000-0000-0000-000000000004'''

-- Security -------------------------------------------------------------------------------------------
select t.ok(not exists (
  select 1 from pg_tables tb cross join (values ('anon'),('authenticated'),('service_role')) r(role)
   where tb.schemaname='bar_private' and has_table_privilege(r.role, format('bar_private.%I',tb.tablename), 'select')),
  'API roles have no table access');
select t.ok(not exists (select 1 from pg_tables where schemaname='bar_private' and not rowsecurity), 'RLS enabled on all tables');
select t.ok(not has_function_privilege('authenticated','bar_private.post_sales_batch(uuid,uuid)','execute'), 'API roles cannot execute posting functions');

-- Stock items ---------------------------------------------------------------------------------------
insert into bar_private.stock_items(sku,name,dimension,base_unit) values
 ('BEER','Bere sticlă 0,5 l','count','pcs'),('VODKA','Vodka','volume','ml'),('TONIC','Apă tonică','volume','ml'),('CORN','Porumb popcorn','mass','g');
insert into t.ids select sku, id from bar_private.stock_items;
insert into bar_private.stock_packages(stock_item_id,name,quantity_in_base_units) values
 (t.id('BEER'),'Bax 20',20),(t.id('VODKA'),'Sticlă 0,7 l',700);

-- 1 · Catalog import -------------------------------------------------------------------------------
insert into bar_private.catalog_import_batches(id,source_system,file_name,file_sha256,prices_valid_from,imported_by)
values ('10000000-0000-0000-0000-000000000001','donau','nomenclator.xlsx',repeat('a',64),'2026-12-01 00:00+02',:OPS);
insert into bar_private.catalog_import_rows(batch_id,row_no,external_code,name,category_name,gross_ron,vat_rate) values
 ('10000000-0000-0000-0000-000000000001',1,'101','Bere 0,5','Bere',15,21),
 ('10000000-0000-0000-0000-000000000001',2,'102','Vodka tonic','Cocktailuri',25,21),
 ('10000000-0000-0000-0000-000000000001',3,'103','Popcorn M','Concesiuni cinema',12,11);
select t.ok((bar_private.validate_catalog_batch('10000000-0000-0000-0000-000000000001',:OPS)->>'blocking')::int=0, 'catalog validates');
select t.ok((bar_private.apply_catalog_batch('10000000-0000-0000-0000-000000000001',:OPS)->>'created')::int=3, 'catalog creates 3 products with aliases');
insert into t.ids select external_code, product_id from bar_private.pos_aliases;
update bar_private.categories set analysis_group='concessions' where name='Concesiuni cinema';
select t.fails($$insert into bar_private.catalog_import_batches(source_system,file_name,file_sha256,prices_valid_from,imported_by)
  values ('donau','copie.xlsx','$$||repeat('a',64)||$$','2026-12-05','00000000-0000-0000-0000-000000000003')$$, 'duplicate key', 'same catalog file rejected');

insert into bar_private.catalog_import_batches(id,source_system,file_name,file_sha256,prices_valid_from,imported_by)
values ('10000000-0000-0000-0000-000000000002','donau','nomenclator2.xlsx',repeat('b',64),'2026-11-01 00:00+02',:OPS);
insert into bar_private.catalog_import_rows(batch_id,row_no,external_code,name,category_name,gross_ron,vat_rate) values
 ('10000000-0000-0000-0000-000000000002',1,'101','Bere 0,5','Bere',16,21),
 ('10000000-0000-0000-0000-000000000002',2,'101','Bere dublură','Bere',16,21);
select t.ok((bar_private.validate_catalog_batch('10000000-0000-0000-0000-000000000002',:OPS)->>'blocking')::int=3, 'backdated price + duplicate code blocked');

insert into bar_private.catalog_import_batches(id,source_system,file_name,file_sha256,prices_valid_from,imported_by)
values ('10000000-0000-0000-0000-000000000003','donau','nomenclator3.xlsx',repeat('c',64),'2026-12-15 00:00+02',:OPS);
insert into bar_private.catalog_import_rows(batch_id,row_no,external_code,name,category_name,gross_ron,vat_rate) values
 ('10000000-0000-0000-0000-000000000003',1,'101','Bere 0,5','Bere',16,21);
select t.ok((bar_private.apply_catalog_batch('10000000-0000-0000-0000-000000000003',:OPS)->>'prices')::int=1, 'new price applied');
select t.ok((select count(*)=2 and count(*) filter (where valid_until='2026-12-15 00:00+02')=1 from bar_private.product_prices where product_id=t.id('101')), 'previous price closed, history kept');

-- 2 · Recipes ---------------------------------------------------------------------------------------
select t.fails($$select bar_private.create_recipe_draft('$$||t.id('101')||$$','00000000-0000-0000-0000-000000000004')$$, 'inactiv', 'inactive member refused');
insert into t.ids values ('r101', bar_private.create_recipe_draft(t.id('101'),:OPS,'rețetar v2'));
select t.fails($$select bar_private.publish_recipe('$$||t.id('r101')||$$','2026-12-01 00:00+02','00000000-0000-0000-0000-000000000003')$$, 'blocante', 'empty recipe cannot be published');
insert into bar_private.recipe_lines(recipe_id,stock_item_id,quantity_base) values (t.id('r101'),t.id('BEER'),1);
select bar_private.publish_recipe(t.id('r101'),'2026-12-01 00:00+02',:OPS);
select t.fails($$update bar_private.recipe_lines set quantity_base=2 where recipe_id='$$||t.id('r101')||$$'$$, 'Only draft', 'published recipe lines immutable');
insert into t.ids values ('r102', bar_private.create_recipe_draft(t.id('102'),:OPS));
insert into bar_private.recipe_lines(recipe_id,stock_item_id,quantity_base) values (t.id('r102'),t.id('VODKA'),50),(t.id('r102'),t.id('TONIC'),150);
select bar_private.publish_recipe(t.id('r102'),'2026-12-01 00:00+02',:OPS);
insert into t.ids values ('r103', bar_private.create_recipe_draft(t.id('103'),:OPS));
insert into bar_private.recipe_lines(recipe_id,stock_item_id,quantity_base) values (t.id('r103'),t.id('CORN'),80);
select bar_private.publish_recipe(t.id('r103'),'2026-12-01 00:00+02',:OPS);
-- v2 of vodka tonic, copied from v1 then changed, from 10 Dec
insert into t.ids values ('r102v2', bar_private.create_recipe_draft(t.id('102'),:OPS));
select t.ok((select count(*)=2 from bar_private.recipe_lines where recipe_id=t.id('r102v2')), 'new draft copies previous version');
update bar_private.recipe_lines set quantity_base=40 where recipe_id=t.id('r102v2') and stock_item_id=t.id('VODKA');
select t.fails($$select bar_private.publish_recipe('$$||t.id('r102v2')||$$','2026-11-01 00:00+02','00000000-0000-0000-0000-000000000003')$$, 'trebuie să înceapă după', 'version cannot start before current');
select bar_private.publish_recipe(t.id('r102v2'),'2026-12-10 00:00+02',:OPS);
select t.ok(bar_private.recipe_at(t.id('102'),'2026-12-09 20:00+02')=t.id('r102') and bar_private.recipe_at(t.id('102'),'2026-12-10 20:00+02')=t.id('r102v2'), 'recipe version resolved by sale time');

-- 3 · Invoice (e-Factura XML) and 4 · receipt with WAC --------------------------------------------
insert into bar_private.suppliers(id,name,tax_id) values ('20000000-0000-0000-0000-000000000001','Distribuitor Test SRL','RO12345678');
insert into bar_private.supplier_invoices(id,supplier_id,invoice_number,issue_date,source_format,document_path,document_sha256,extraction_method,total_net,total_vat,total_gross,uploaded_by)
values ('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','DT-100','2026-12-05','xml','invoices/dt-100.xml',repeat('d',64),'efactura_xml',300,58.80,358.80,:OPS);
insert into bar_private.supplier_invoice_lines(invoice_id,line_no,description,supplier_code,quantity,line_net,vat_rate,line_vat,line_kind,stock_item_id,package_id) values
 ('30000000-0000-0000-0000-000000000001',1,'Bere 0,5 bax','B05',2,160,21,33.60,'stock',t.id('BEER'),(select id from bar_private.stock_packages where name='Bax 20')),
 ('30000000-0000-0000-0000-000000000001',2,'Vodka 0,7','V07',2,140,21,29.40,'stock',t.id('VODKA'),(select id from bar_private.stock_packages where name='Sticlă 0,7 l')),
 ('30000000-0000-0000-0000-000000000001',3,'Discount comercial',null,1,-30,21,-6.30,'discount',null,null),
 ('30000000-0000-0000-0000-000000000001',4,'Garanție SGR',null,40,20,0,0,'deposit',null,null),
 ('30000000-0000-0000-0000-000000000001',5,'Paie',null,1,10,21,2.10,'expense',null,null);
select t.ok((select quantity_base from bar_private.supplier_invoice_lines where line_no=1 and invoice_id='30000000-0000-0000-0000-000000000001')=40, 'package converted to base units');
select t.fails($$select bar_private.validate_invoice('30000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000003')$$, 'nu are drept', 'operations cannot validate invoices');
select t.ok((bar_private.validate_invoice('30000000-0000-0000-0000-000000000001',:FIN)->>'blocking')::int=1, 'expense line without category blocks');
update bar_private.supplier_invoice_lines set cost_category_id=(select id from bar_private.cost_categories where code='consumables') where line_no=5 and invoice_id='30000000-0000-0000-0000-000000000001';
select t.ok((bar_private.validate_invoice('30000000-0000-0000-0000-000000000001',:FIN)->>'blocking')::int=0, 'invoice validates');
select t.ok((select count(*)=1 from bar_private.cost_entries where source='invoice' and amount_net=10), 'expense line posted to costs');
select t.ok((select count(*)=2 from bar_private.supplier_item_aliases), 'supplier codes learned');
insert into t.ids values ('rc1', bar_private.create_receipt_from_invoice('30000000-0000-0000-0000-000000000001','2026-12-05 10:00+02',:OPS));
select t.ok((select string_agg(total_cost_net::text,',' order by total_cost_net) from bar_private.goods_receipt_lines where receipt_id=t.id('rc1'))='126.0000,144.0000', 'discount spread proportionally, deposit excluded');
select bar_private.post_receipt(t.id('rc1'),:FIN);
select t.ok((select avg_unit_cost from bar_private.stock_balances where stock_item_id=t.id('BEER'))=3.6, 'beer WAC 3.60');
select t.ok((select avg_unit_cost from bar_private.stock_balances where stock_item_id=t.id('VODKA'))=0.09, 'vodka WAC 0.09/ml');
select t.fails($$select bar_private.post_receipt('$$||t.id('rc1')||$$','00000000-0000-0000-0000-000000000002')$$, 'deja', 'receipt cannot be posted twice');
select bar_private.post_opening_stock(t.id('TONIC'),5000,0.01,'2026-12-01 08:00+02',:FIN);
select bar_private.post_opening_stock(t.id('CORN'),10000,0.02,'2026-12-01 08:00+02',:FIN);
select t.fails($$select bar_private.post_opening_stock('$$||t.id('BEER')||$$',1,1,now(),'00000000-0000-0000-0000-000000000002')$$, 'înainte de orice', 'opening only before movements');
select t.fails('update bar_private.stock_movements set quantity_base=1', 'append-only', 'ledger append-only');

-- 5 · Sales import + 6 · consumption ---------------------------------------------------------------
insert into bar_private.sales_import_batches(id,source_system,channel,file_name,file_sha256,period_from,period_to,declared_gross_total,imported_by)
values ('40000000-0000-0000-0000-000000000001','donau','file','vanzari-08-09.csv',repeat('e',64),'2026-12-08','2026-12-09',112,:OPS);
insert into bar_private.sales_import_lines(batch_id,line_no,document_ref,sold_at,external_product_code,product_name_raw,quantity,unit_gross,line_gross,vat_rate,sale_kind) values
 ('40000000-0000-0000-0000-000000000001',1,'B1','2026-12-08 20:00+02','101','Bere',2,15,30,21,'commercial'),
 ('40000000-0000-0000-0000-000000000001',2,'B1','2026-12-08 20:00+02','102','Vodka tonic',1,25,25,21,'commercial'),
 ('40000000-0000-0000-0000-000000000001',3,'B2','2026-12-09 01:30+02','101','Bere',1,15,15,21,'commercial'),
 ('40000000-0000-0000-0000-000000000001',4,'B3','2026-12-09 19:00+02','101','Bere',1,15,15,21,'commercial'),
 ('40000000-0000-0000-0000-000000000001',5,'B3','2026-12-09 19:00+02','101','Bere',1,15,15,21,'commercial'),
 ('40000000-0000-0000-0000-000000000001',6,'B3','2026-12-09 19:05+02','102','Vodka tonic',1,25,25,21,'void'),
 ('40000000-0000-0000-0000-000000000001',7,'B4','2026-12-09 19:10+02','103','Popcorn',1,12,12,11,'commercial'),
 ('40000000-0000-0000-0000-000000000001',8,'B5','2026-12-09 19:20+02','101','Bere protocol',1,0,0,21,'protocol');
select t.ok((bar_private.validate_sales_batch('40000000-0000-0000-0000-000000000001',:OPS)->>'blocking')::int=0, 'sales batch validates (01:30 belongs to 8 Dec business day)');
select t.ok((select count(distinct dedupe_key)=8 from bar_private.sales_import_lines where batch_id='40000000-0000-0000-0000-000000000001'), 'identical lines on same receipt get distinct keys');
select t.ok((bar_private.post_sales_batch('40000000-0000-0000-0000-000000000001',:OPS)->>'posted_lines')::int=7, 'sales posted, void excluded');
select t.ok((select quantity_base from bar_private.stock_balances where stock_item_id=t.id('BEER'))=34, 'beer consumed: 40 - 6');
select t.ok((select quantity_base from bar_private.stock_balances where stock_item_id=t.id('VODKA'))=1350 and (select quantity_base from bar_private.stock_balances where stock_item_id=t.id('TONIC'))=4850, 'cocktail consumed via recipe');
select t.ok((select consumption_cost from bar_private.sales_lines where line_no=2 and batch_id='40000000-0000-0000-0000-000000000001')=6.0, 'vodka tonic cost 50×0.09 + 150×0.01 = 6.00');
select t.ok((select business_date from bar_private.sales_lines where line_no=3 and batch_id='40000000-0000-0000-0000-000000000001')='2026-12-08', 'after-midnight sale on previous business day');
select t.fails($$insert into bar_private.sales_import_batches(source_system,channel,file_name,file_sha256,period_from,period_to,imported_by)
  values ('donau','file','copie.csv','$$||repeat('e',64)||$$','2026-12-08','2026-12-09','00000000-0000-0000-0000-000000000003')$$, 'duplicate key', 'same sales file rejected');

-- overlapping export 9–10 Dec: B3 lines again + a new sale after recipe v2
insert into bar_private.sales_import_batches(id,source_system,channel,file_name,file_sha256,period_from,period_to,imported_by)
values ('40000000-0000-0000-0000-000000000002','donau','file','vanzari-09-10.csv',repeat('f',64),'2026-12-09','2026-12-10',:OPS);
insert into bar_private.sales_import_lines(batch_id,line_no,document_ref,sold_at,external_product_code,quantity,unit_gross,line_gross,vat_rate) values
 ('40000000-0000-0000-0000-000000000002',1,'B3','2026-12-09 19:00+02','101',1,15,15,21),
 ('40000000-0000-0000-0000-000000000002',2,'B3','2026-12-09 19:00+02','101',1,15,15,21),
 ('40000000-0000-0000-0000-000000000002',3,'B9','2026-12-10 21:00+02','102',2,25,50,21);
select t.ok((bar_private.post_sales_batch('40000000-0000-0000-0000-000000000002',:OPS)->>'skipped_duplicates')::int=2, 'overlap deduplicated');
select t.ok((select quantity_base from bar_private.stock_balances where stock_item_id=t.id('VODKA'))=1270, 'v2 recipe (40 ml) used after 10 Dec');

insert into bar_private.sales_import_batches(id,source_system,channel,external_batch_ref,period_from,period_to,imported_by)
values ('40000000-0000-0000-0000-000000000003','newpos','api','sync-1','2026-12-10','2026-12-10',:OPS);
insert into bar_private.sales_import_lines(batch_id,line_no,external_line_id,sold_at,external_product_code,quantity,line_gross,vat_rate) values
 ('40000000-0000-0000-0000-000000000003',1,'L-1','2026-12-10 18:00+02','X1',1,15,21),
 ('40000000-0000-0000-0000-000000000003',2,'L-2','2026-12-12 18:00+02','X1',1,15,21);
select t.ok((bar_private.validate_sales_batch('40000000-0000-0000-0000-000000000003',:OPS)->>'blocking')::int=2, 'new POS: unmapped code and out-of-period blocked');
insert into bar_private.pos_aliases(source_system,external_code,product_id) values ('newpos','X1',t.id('101'));
delete from bar_private.sales_import_lines where batch_id='40000000-0000-0000-0000-000000000003' and line_no=2;
select t.ok((bar_private.post_sales_batch('40000000-0000-0000-0000-000000000003',:OPS)->>'posted_lines')::int=1, 'new POS posts through alias only, same ledger');

-- second receipt at a different cost: WAC
insert into bar_private.goods_receipts(id,received_at,created_by) values ('50000000-0000-0000-0000-000000000001','2026-12-11 10:00+02',:OPS);
insert into bar_private.goods_receipt_lines(receipt_id,stock_item_id,quantity_base,total_cost_net) values ('50000000-0000-0000-0000-000000000001',t.id('BEER'),20,100);
select bar_private.post_receipt('50000000-0000-0000-0000-000000000001',:FIN);
-- beer: 33 pcs @3.60 + 20 @5.00 = 218.80 / 53
select t.ok((select avg_unit_cost from bar_private.stock_balances where stock_item_id=t.id('BEER'))=round(218.8/53,8), 'WAC recomputed on second receipt');

-- 7 · Waste, inventory, reorder --------------------------------------------------------------------
select bar_private.record_waste(t.id('BEER'),1,'breakage',null,'2026-12-11 12:00+02',:OPS);
select t.fails($$select bar_private.record_waste('$$||t.id('BEER')||$$',1,'other',null,now(),'00000000-0000-0000-0000-000000000003')$$, 'check', 'other reason needs a note');
insert into bar_private.inventory_counts(id,counted_at,scope,created_by) values ('60000000-0000-0000-0000-000000000001','2026-12-11 23:00+02','partial',:OPS);
insert into bar_private.inventory_count_lines(count_id,stock_item_id,counted_qty_base,counted_by) values ('60000000-0000-0000-0000-000000000001',t.id('BEER'),50,:OPS);
select t.ok((bar_private.post_inventory_count('60000000-0000-0000-0000-000000000001',:OPS)->>'items')::int=1, 'partial inventory posted');
select t.ok((select variance_qty from bar_private.inventory_count_lines where count_id='60000000-0000-0000-0000-000000000001')=-2, 'shortage of 2 beers recorded');
select t.fails($$update bar_private.inventory_count_lines set counted_qty_base=52$$, 'nu mai poate', 'posted inventory locked');
update bar_private.stock_items set reorder_point=60, par_level=100, preferred_package_id=(select id from bar_private.stock_packages where name='Bax 20'),
  preferred_supplier_id='20000000-0000-0000-0000-000000000001' where id=t.id('BEER');
select t.ok((select packages=3 and proposed_base=60 from bar_private.reorder_proposals('2026-12-11') where sku='BEER'), 'reorder: 50 on hand → 3 cases to reach 100');

-- 8 · Controlling -----------------------------------------------------------------------------------
select t.ok(bar_private.monthly_controlling('2026-12-01',:FIN)->'income_tax'->>'status'='lipsă regulă fiscală', 'no tax estimate without fiscal rule');
insert into bar_private.fiscal_rules(id,kind,regime,rate_percent,valid_from,created_by) values ('70000000-0000-0000-0000-000000000001','income_tax','micro',1,'2026-01-01',:FIN);
select t.ok(bar_private.monthly_controlling('2026-12-01',:FIN)->'income_tax'->>'status'='regulă nevalidată', 'unvalidated rule not used');
select bar_private.validate_fiscal_rule('70000000-0000-0000-0000-000000000001',:FIN);
insert into bar_private.recurring_costs(category_id,name,monthly_amount_net,valid_from,created_by)
 values ((select id from bar_private.cost_categories where code='rent'),'Cotă spațiu bar',100,'2026-12-01',:FIN);
insert into bar_private.variable_cost_rates(category_id,percent_of_gross,valid_from,created_by)
 values ((select id from bar_private.cost_categories where code='card_fees'),1,'2026-12-01',:FIN);
insert into bar_private.reserve_rules(name,basis,value,valid_from,created_by) values ('Rezervă reparații','revenue_net_percent',2,'2026-12-01',:FIN);
select t.fails($$select bar_private.monthly_controlling('2026-12-01','00000000-0000-0000-0000-000000000003')$$, 'nu are drept', 'operations cannot read controlling');
create temp table c as select bar_private.monthly_controlling('2026-12-01',:FIN) j;
select jsonb_pretty(j) from c;
select t.ok((select (j->'revenue'->>'gross')::numeric = 30+25+15+15+15+12+15+50 from c), 'commercial gross revenue');
select t.ok((select (j->'revenue'->'by_group' ? 'concessions') from c), 'concessions analysed separately inside the same profit center');
select t.ok((select (j->'variable_costs'->>'total')::numeric = round(177*0.01,2)+10 from c), 'variable = 1% card fees + invoice consumables');
select t.ok((select (j->'break_even'->>'revenue_net')::numeric = round(100/(j->>'contribution_ratio')::numeric,0)
                  or abs((j->'break_even'->>'revenue_net')::numeric - 100/((j->>'contribution_margin')::numeric/(j->'revenue'->>'net')::numeric)) < 0.05 from c), 'break-even = fixed / contribution ratio');
select t.ok((select (j->'income_tax'->>'amount')::numeric = round((j->'revenue'->>'net')::numeric*0.01,2) from c), 'micro tax 1% of net revenue once validated');
select t.ok((select (j->'vat_estimate'->>'input')::numeric = 58.80 from c), 'input VAT from validated invoice');
select t.ok((select count(*)=3 and bool_and(recipe_cost>0) from bar_private.product_margins('2026-12-12 12:00+02')), 'product margins computed for all products');

select t.ok((select count(*) > 20 from bar_private.audit_log), 'actions audited');
\echo ALL BAR DB TESTS PASSED
