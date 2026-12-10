import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { parseCSV, normalizeSales } from '../web/sales-import.mjs';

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
  await assert.rejects(query("select public.bar_write('sales.stage','{}')"), { code: '42501' });
  assert.equal((await query("select public.bar_read('stock') as result")).rows[0].result, null);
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
  await assert.rejects(write('invoice.save', { ...draftInvoice, id: invoice }), { code: 'P0001' });
  assert.equal((await query("select public.bar_read('invoice-ai') as result")).rows[0].result, true);
  await assert.rejects(write('sales.approve', { id: report }), { code: 'P0001' });
  await db.exec("reset role; update bar_private.members set active=false where email='ops@example.invalid'; set role authenticated;");
  await session(1);
  await assert.rejects(query("select public.bar_read('session')"), { code: '42501' });
});
