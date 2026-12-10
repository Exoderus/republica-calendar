import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { parseCSV, normalizeSales } from '../web/sales-import.mjs';
import { hasInvoiceFilename, looksLikeInvoice, matchPhotoProduct, parsePhotoText } from '../web/pos-photo-parse.mjs';

import { invoicePieceCount } from '../web/invoice-units.mjs';

test('purchase units convert packs only when the invoice bills a pack', () => {
  assert.equal(invoicePieceCount(180, 'Buc', 'Sodă PET 0.5L (12) SGR'), 180);
  assert.equal(invoicePieceCount(40, 'ST', 'Bere sticlă 0.5L (20)'), 40);
  assert.equal(invoicePieceCount(6, 'PAC', 'Bere PAC (3+1) sticlă'), 24);
  assert.equal(invoicePieceCount(6, 'bax', 'Produs cu ambalaj necunoscut'), null);
  assert.equal(invoicePieceCount(6, 'PAC', 'Produs (3) (12)'), null);
  assert.equal(invoicePieceCount(1, 'Buc', 'Butoi KEG 30L'), null);
  assert.equal(invoicePieceCount(72, 'Buc', 'Garanție SGR PET'), null);
});

const sql = name => readFile(new URL(name, import.meta.url), 'utf8');

test('CSV preserves codes, validates dates and currency precision', () => {
  const columns = { day: 0, code: 1, quantity: 2, gross: 3, vat: 4 };
  const rows = parseCSV('\ufeffdate;code;qty;gross;vat\r\n2026-02-28;"0001";1;15,40;2,40');
  assert.equal(normalizeSales(rows, columns)[0].external_product_code, '0001');
  assert.equal(normalizeSales(rows, columns)[0].gross_ron, '15.40');
  assert.throws(() => normalizeSales(parseCSV('a;b;c;d;e\n2026-02-30;x;1;15;2'), columns), /Invalid date/);
  assert.throws(() => normalizeSales(parseCSV('a;b;c;d;e\n2026-02-28;x;1;15,401;2'), columns), /Too many decimals/);
  assert.throws(() => parseCSV('date;code\n2026-02-28;"truncated'), /Unclosed quote/);
});

test('POS photo ignores invoices, metadata and ambiguous rows', () => {
  const values = parsePhotoText('Cafea espresso 2 24,00 RON\nApă 500 6 36,00\nTotal 60,00\nLimonadă 3');
  assert.deepEqual(values, [
    { label: 'Cafea espresso', quantity: '2', gross: '24.00' },
  ]);
  assert.ok(hasInvoiceFilename('factura furnizor.jpeg'));
  assert.ok(looksLikeInvoice('Data scadenta 12/07/2026\nFufnizor XYZ\nProdus 24 122,98'));
  assert.deepEqual(parsePhotoText('Factură fiscală\nCumpărător XYZ\nProdus 24 122,98'), []);
  assert.deepEqual(parsePhotoText('Nr. Reg. Com. 20200924 16,99\nCeai 2,00 24,00'), [{label:'Ceai',quantity:'2.00',gross:'24.00'}]);
  assert.equal(matchPhotoProduct('Cafea express0', [{ sku: '001', name: 'Cafea espresso' }]), null);
  assert.equal(matchPhotoProduct('Limondă', [{ sku: '002', name: 'Limonadă' }]).sku, '002');
  assert.equal(matchPhotoProduct('Apă', [{ sku: 'a', name: 'Apă' }, { sku: 'b', name: 'Apa' }]), null);
});

test('migrations, engines and verified Google access in an isolated database', async t => {
  const db = new PGlite({ extensions: { btree_gist } });
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema extensions; create schema auth;
    create table auth.identities(user_id uuid, provider text, provider_id text, identity_data jsonb);
    create function auth.jwt() returns jsonb language sql stable as
    'select nullif(current_setting(''request.jwt.claims'',true),'''')::jsonb';
    create function auth.uid() returns uuid language sql stable as
    'select (auth.jwt()->>''sub'')::uuid';
  `);
  const files = await readdir(new URL('../db/', import.meta.url));
  for (const file of files.sort()) await db.exec(await sql('../db/' + file));
  await db.exec(await sql('./inventory_sales_rollback.sql'));
  await db.exec(await sql('./finance_rollback.sql'));
  await db.exec(`
    insert into bar_private.members(email,display_name,role,google_invited) values
      ('ops@example.invalid','Operator','operations',true),
      ('owner@example.invalid','Administrator','admin',true);
    insert into auth.identities values
      ('00000000-0000-0000-0000-000000000001','google','test-operator','{"email":"ops@example.invalid","email_verified":true}'),
      ('00000000-0000-0000-0000-000000000002','google','unverified','{"email":"owner@example.invalid","email_verified":false}'),
      ('00000000-0000-0000-0000-000000000003','google','test-admin','{"email":"owner@example.invalid","email_verified":true}');
    set role anon;
  `);
  const query = statement => db.query(statement);
  await assert.rejects(query("select public.bar_read('session')"), { code: '42501' });
  await assert.rejects(query("select public.bar_invoice_scan_match(repeat('a',64))"), { code: '42501' });
  await assert.rejects(query("select * from bar_private.products"), { code: '42501' });
  await db.exec("set role authenticated");
  await db.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({
    sub: '00000000-0000-0000-0000-000000000002', user_metadata: { email_verified: true },
  })]);
  await assert.rejects(query("select public.bar_read('session')"), { code: '42501' });
  const session = id => db.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({
    sub: '00000000-0000-0000-0000-00000000000' + id,
  })]);
  await session(1);
  assert.equal((await query("select public.bar_read('session') as result")).rows[0].result.role, 'operations');
  await assert.rejects(query("select public.bar_read('finance')"), { code: '42501' });
  await assert.rejects(query("select public.bar_read('invoice-reference')"), { code: '42501' });
  await assert.rejects(query("select public.bar_invoice_scan_match(repeat('a',64))"), { code: '42501' });
  await assert.rejects(query("select public.bar_write('sales.stage','{}')"), { code: '42501' });
  const catalogStock = (await query("select public.bar_read('stock') as result")).rows[0].result;
  assert.equal(catalogStock.filter(i => i.sku.startsWith('bar:drink:')).length, 14);
  assert.ok(catalogStock.filter(i => i.sku.startsWith('bar:drink:')).every(i => i.active && i.base_unit === 'pcs' && i.quantity == null));
  const drinksCatalog = (await query("select public.bar_read('catalog') as result")).rows[0].result;
  assert.equal(drinksCatalog.products.filter(i => i.sku.startsWith('bar:drink:')).length, 14);
  assert.equal(drinksCatalog.recipes.filter(i => i.status === 'published').length, 14);
  await session(3);
  assert.equal((await query("select public.bar_read('session') as result")).rows[0].result.role, 'admin');
  const providers = await query("select public.bar_read('invoices') as result");
  assert.deepEqual(providers.rows[0].result, { invoices: null, evidence: null });
  const csv = Buffer.from('day;code;qty;gross\n2020-01-01;0001;1;8').toString('base64');
  const draft = { provider: 'Test local', file: csv, rows: [
    { row_no: 2, business_day: '2020-01-01', external_product_code: '0001', quantity: '1', gross_ron: '8' },
  ] };
  const write = async (action, data) => (await db.query("select public.bar_write($1,$2) as result",
    [action, JSON.stringify(data)])).rows[0].result;
  const report = await write('sales.stage', draft);
  assert.equal(await write('sales.stage', draft), report);
  const detail = (await db.query("select public.bar_read('sales-report',$1) as result", [report])).rows[0].result;
  assert.equal(detail.rows[0].classification, 'unresolved');
  assert.equal(detail.days.length, 1);
  const jpeg = Buffer.from([255,216,255,1,1,255,217]).toString('base64');
  const photo = { ...draft, media_type: 'image/jpeg', file: jpeg };
  const photoId = await write('sales.stage', photo);
  assert.notEqual(photoId, report);
  assert.equal(await write('sales.stage', photo), photoId);
  const photoDetail = (await db.query("select public.bar_read('sales-report',$1) as result", [photoId])).rows[0].result;
  const archived = (await db.query("select public.bar_read('document',$1) as result", [photoDetail.document_id])).rows[0].result;
  assert.equal(archived.type, 'image/jpeg');
  assert.equal(archived.body, jpeg);
  await assert.rejects(write('sales.stage', { ...photo, file: csv }), { code: 'P0001' });
  assert.equal((await query("select public.bar_read('forecast') as result")).rows[0].result.covered_days, 0);
  const itemId = 'c0000000-0000-0000-0000-000000000001';
  await db.exec(`
    reset role;
    insert into bar_private.stock_items(id,sku,name,dimension,base_unit,active,reorder_point,safety_stock)
    values ('${itemId}','LOCAL-ML','Test purchase material','volume','ml',false,15,10);
    set role authenticated;
  `);
  const openDate = (await query("select ((now() at time zone 'Europe/Bucharest')::date-4)::text as day")).rows[0].day;
  const opening = 'b0000000-0000-0000-0000-000000000001';
  await write('count.save', { id: opening, kind: 'opening', at: openDate + 'T09:00', lines: [{ stock_item_id: itemId, quantity: 75 }] });
  const itemState = async () => (await query("select public.bar_read('stock') as result")).rows[0].result.find(i => i.id === itemId);
  assert.equal((await itemState()).active, false);
  assert.equal((await itemState()).quantity, null);
  await session(1);
  await assert.rejects(write('count.post', { id: opening, day: openDate }), { code: '42501' });
  await session(3);
  assert.equal(await write('count.post', { id: opening, day: openDate }), 1);
  assert.equal(await write('count.post', { id: opening, day: openDate }), 0);
  assert.equal((await itemState()).active, true);
  assert.equal((await itemState()).quantity, 75);
  assert.equal(await write('forecast.settings', { id: itemId, lead: 2, cover: 6 }), itemId);
  const withoutSales = (await query("select public.bar_read('forecast') as result")).rows[0].result.items.find(i => i.id === itemId);
  assert.equal(withoutSales.quantity, 75);
  assert.equal(withoutSales.order_in_days, null);
  assert.equal(withoutSales.order_quantity, null);
  await db.exec(`
    reset role;
    insert into bar_private.sales_day_coverage(business_day,scope_key,import_id,approved_by)
    select (now() at time zone 'Europe/Bucharest')::date-g,'bar_all','${report}',id
    from generate_series(1,3) as g cross join bar_private.members where email='owner@example.invalid';
    insert into bar_private.sales_day_postings(import_id,business_day,scope_key,movement_count,posted_by)
    select import_id,business_day,scope_key,1,approved_by from bar_private.sales_day_coverage where import_id='${report}';
    insert into bar_private.stock_movements(stock_item_id,effective_at,movement_type,quantity_delta,source_key,actor_id,reason)
    select '${itemId}',(business_day::timestamp+interval '22 hours') at time zone 'Europe/Bucharest',
      'waste',-15,business_day::text||'-local-waste',approved_by,'Local isolated test only'
    from bar_private.sales_day_coverage where import_id='${report}';
    set role authenticated;
  `);
  const stockProjection = (await query("select public.bar_read('forecast') as result")).rows[0].result;
  assert.equal(stockProjection.covered_days, 3);
  const projectedItem = stockProjection.items.find(i => i.id === itemId);
  assert.equal(projectedItem.quantity, 30);
  assert.equal(projectedItem.daily_rate, 15);
  assert.equal(projectedItem.order_in_days, 0);
  assert.equal(projectedItem.order_quantity, 105);
  const pdf = Buffer.from('%PDF-1.7\n% Isolated test document').toString('base64');
  const draftInvoice = { supplier_name: 'Local test supplier', supplier_tax: '12345678', number: 'QA-1',
    date: '2020-01-02', net: '9', tax: '1', gross: '10', file: pdf, lines: [
      { description: 'Local test expense', quantity_document: '1', unit_document: 'pcs',
        net_amount: '9', tax_amount: '1', recoverable_tax_amount: '1', line_kind: 'expense' },
    ] };
  const invoice = await write('invoice.save', draftInvoice);
  assert.equal(await write('invoice.save', draftInvoice), invoice);
  assert.equal(await write('invoice.validate', { id: invoice }), 1);
  const verified = (await db.query("select public.bar_read('invoice',$1) as result", [invoice])).rows[0].result;
  assert.equal(verified.status, 'validated');
  assert.equal(verified.legal_name, draftInvoice.supplier_name);
  const original = (await db.query("select public.bar_read('document',$1) as result", [verified.document_id])).rows[0].result;
  assert.equal(original.body, pdf);
  const invoiceScan = Buffer.from([255, 216, 255, 9, 255, 217]).toString('base64');
  const jpgDraft = { ...draftInvoice, number: 'QA-JPG', file: invoiceScan, media_type: 'image/jpeg' };
  const jpgInvoice = await write('invoice.save', jpgDraft);
  assert.equal(await write('invoice.save', jpgDraft), jpgInvoice);
  const jpgDetail = (await db.query("select public.bar_read('invoice',$1) as result", [jpgInvoice])).rows[0].result;
  const jpgOriginal = (await db.query("select public.bar_read('document',$1) as result", [jpgDetail.document_id])).rows[0].result;
  assert.deepEqual(jpgOriginal, { type: 'image/jpeg', body: invoiceScan });
  assert.equal(await write('invoice.validate', { id: jpgInvoice }), 1);
  await assert.rejects(write('invoice.save', { ...jpgDraft, file: pdf }), /JPEG/);
  await assert.rejects(write('invoice.save', { ...jpgDraft, media_type: 'text/csv' }), /PDF sau JPG/);
  await assert.rejects(write('invoice.save', { ...draftInvoice, id: invoice }), { code: 'P0001' });
  assert.equal((await query("select public.bar_read('invoice-ai') as result")).rows[0].result, true);
  await assert.rejects(write('sales.approve', { id: report }), { code: 'P0001' });
  const bottle = 'c0000000-0000-0000-0000-000000000022';
  const product = 'c0000000-0000-0000-0000-000000000023';
  await db.exec(`
    reset role;
    insert into bar_private.stock_items(id,sku,name,dimension,base_unit,active)
      values ('${bottle}','QA-BOTTLE','Test bottle','count','pcs',false);
    insert into bar_private.categories(id,code,name)
      values('c0000000-0000-0000-0000-000000000024','qa_drinks','QA Drinks');
    insert into bar_private.products(id,category_id,sku,name,kind,active)
      values ('${product}','c0000000-0000-0000-0000-000000000024','QA-DIRECT','Test beverage','direct',false);
    set role authenticated;
  `);
  const receiving = { ...draftInvoice, number: 'QA-RECEIVING', date: openDate, at: openDate + 'T09:00',
    file: Buffer.from('%PDF-1.7\n% Test received merchandise').toString('base64'),
    lines: [{ ...draftInvoice.lines[0], description: '24 test bottles', line_kind: 'stock',
      quantity_document: '24', quantity_base: '24', stock_item_id: bottle }] };
  await assert.rejects(write('invoice.receive', receiving), /Lipsește stocul inițial/);
  const receipts = { ...receiving, zero_opening: true };
  const entry = await write('invoice.receive', receipts);
  assert.equal(entry.received, true);
  assert.deepEqual(await write('invoice.receive', receipts), { invoice: entry.invoice, received: false });
  const stockQty = async () => (await query("select public.bar_read('stock') as result")).rows[0].result
    .find(item => item.id === bottle).quantity;
  assert.equal(await stockQty(), 24);
  const today = (await query("select (now() at time zone 'Europe/Bucharest')::date::text as day")).rows[0].day;
  const todayPhoto = await write('sales.stage', { ...photo,
    file: Buffer.from([255,216,255,1,6,255,217]).toString('base64'),
    rows: [{ row_no: 1, business_day: today, product_id: product, external_product_code: 'QA-DIRECT', quantity: '3', gross_ron: '8' }],
  });
  const photoReport = (await db.query("select public.bar_read('sales-report',$1) as result", [todayPhoto])).rows[0].result;
  assert.equal(photoReport.source_media, 'image/jpeg');
  const posting = { id: todayPhoto, rows: [{ id: photoReport.rows[0].id, product_id: product, classification: 'commercial',
    stock_effect: 'consume', consumption_day: today }],
    days: [{ day: today, declared_zero: false, gross: '8' }],
  };
  await assert.rejects(write('sales.approve_post', posting), /Unmapped product/);
  assert.equal(await stockQty(), 24);
  posting.rows[0].stock_item_id = bottle;
  assert.equal(await write('sales.approve_post', posting), 1);
  assert.equal(await write('sales.approve_post', posting), 0);
  assert.equal(await stockQty(), 21);
  const evidence = 'c0000000-0000-0000-0000-000000000033';
  await db.exec(`
    reset role;
    insert into bar_private.purchase_cost_evidence(id,supplier_id,invoice_number,invoice_date,source_ref,source_sha256,net_total,tax_total,gross_total)
    select '${evidence}',id,'QA-REF','2020-01-02','test reference',repeat('a',64),9,1,10
    from bar_private.suppliers where tax_id_normalized='12345678';
    insert into bar_private.invoice_reference_scans values(repeat('b',64),'${evidence}');
    set role authenticated;
  `);
  const scanMatch = async letter => (await db.query("select public.bar_invoice_scan_match(repeat($1,64)) as result",[letter])).rows[0].result;
  assert.equal(await scanMatch('a'), evidence);
  assert.equal(await scanMatch('b'), evidence);
  assert.equal(await scanMatch('c'), null);

  await db.exec("reset role; update bar_private.members set active=false where email='ops@example.invalid'; set role authenticated;");
  await session(1);
  await assert.rejects(query("select public.bar_read('session')"), { code: '42501' });
});
