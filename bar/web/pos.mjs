import { photoImport } from './pos-photo.mjs';
import { normalizeSales, parseCSV } from './sales-import.mjs';
import { actions, check, choice, details, field, group, h, input, list, money, numeric, optional,
  panel, status, table, upload } from './ui.mjs';

export async function sales(app) {
  const [history, catalog] = await Promise.all([app.read('sales'), app.read('catalog')]);
  const imports = list(history);
  const file = input(null, 'file', { accept: '.csv,.tsv,text/csv,text/tab-separated-values' });
  const provider = input('', 'text', { maxlength: 100, placeholder: 'Denumire sistem POS' });
  const delimiter = choice([[';', 'Punct și virgulă'], [',', 'Virgulă'], ['\t', 'Tabulator']], ';');
  const decimal = choice([[',', 'Virgulă'], ['.', 'Punct']], ',');
  const mapping = h('div');
  const preview = h('div');
  const setup = [['day','Data (AAAA-LL-ZZ)'], ['code','Cod produs'], ['quantity','Cantitate'], ['gross','Valoare brută RON'], ['vat','TVA RON']];
  async function mapFile() {
    await upload(file.files[0]);
    const selected = file.files[0];
    const separator = delimiter.value;
    const rows = parseCSV(await selected.text(), separator);
    if (rows.length < 2 || rows.length > 3001) throw Error('Raportul trebuie să aibă 1–3.000 de poziții.');
    const selects = Object.fromEntries(setup.map(([key]) =>
      [key, choice(rows[0].map((name, i) => [i, name || 'Coloana ' + (i + 1)]), null, 'Alege coloana')]));
    mapping.replaceChildren(group(setup.map(([key, title]) => field(title, selects[key]))),
      actions(app.button('Verifică maparea', async () => {
        if (file.files[0] !== selected || delimiter.value !== separator) throw Error('Recitește antetul după schimbarea fișierului sau a separatorului.');
        const columns = Object.fromEntries(Object.entries(selects).map(([key, node]) =>
          [key, node.value === '' ? null : Number(node.value)]));
        const normalized = normalizeSales(rows, columns, decimal.value);
        preview.replaceChildren(h('p', {}, normalized.length + ' poziții. Sunt afișate primele ' + Math.min(normalized.length, 12) + '.'),
          table(['Zi', 'Cod', 'Cantitate', 'Brut', 'TVA'], normalized.slice(0, 12).map(x =>
            [x.business_day,x.external_product_code,x.quantity,money(x.gross_ron),money(x.vat_ron)])),
          actions(app.button('Salvează pentru revizie', async () => {
            if (!provider.value.trim()) throw Error('Completează denumirea sistemului POS.');
            const id = await app.write('sales.stage', { provider: provider.value, file: await upload(selected), rows: normalized });
            app.go('report', id);
          }, true)));
      })));
    preview.replaceChildren();
    for (const select of [...Object.values(selects), decimal]) select.onchange = () => preview.replaceChildren();
  }
  file.addEventListener('change', () => { mapping.replaceChildren(); preview.replaceChildren(); });
  delimiter.addEventListener('change', () => { mapping.replaceChildren(); preview.replaceChildren(); });
  return h('div', {}, photoImport(app, catalog), panel('Importă un raport de vânzări', h('p', {}, 'Încarcă un CSV consolidat pentru Bar și Cinema Concessions, cu poziții pe produs și zi închisă.'),
    group(field('Fișier CSV sau TSV', file), field('Sistem POS', provider), field('Separator coloane', delimiter), field('Separator zecimal', decimal)),
    actions(app.button('Citește antetul', mapFile)), mapping, preview),
    panel('Rapoarte importate', table(['Sistem', 'De la', 'Până la', 'Stare'], imports.map(r => [
      app.button(r.provider, () => app.go('report', r.id)), r.period_start, r.period_end, status(r.status),
    ]))));
}

const classes = [
  ['unresolved', 'De clasificat'], ['commercial', 'Comercial'], ['protocol', 'Protocol'], ['staff', 'Personal'],
  ['tip', 'Bacșiș'], ['void', 'Anulat'], ['refund', 'Retur'], ['deposit', 'Garanție'], ['deposit_refund', 'Retur garanție'],
];
const effects = [['review', 'De verificat'], ['consume', 'Consumă'], ['none', 'Fără consum']];

export async function salesReport(app, id) {
  const [report, data, materials] = await Promise.all([app.read('sales-report', id), app.read('catalog'), app.read('stock')]);
  if (!report) throw Error('Raport inexistent.');
  const editable = ['draft', 'review'].includes(report.status);
  const fromPhoto = report.source_media === 'image/jpeg';
  const bottles = list(materials).filter(item => item.active && item.base_unit === 'pcs').map(item => [item.id, item.name]);
  const source = h('div');
  const viewPhoto = app.button('Vezi fotografia din arhivă', async () => {
    const document = await app.read('document', report.document_id);
    if (!document || document.type !== 'image/jpeg') throw Error('Acest raport nu are o fotografie arhivată.');
    source.replaceChildren(h('img', { class: 'pos-photo-preview', alt: 'Raportul POS din arhivă',
      src: 'data:image/jpeg;base64,' + document.body.replace(/\s/g, '') }));
  });
  const products = list(data.products);
  const codes = h('datalist', { id: 'products' }, products.map(p => h('option', { value: p.sku }, p.name + (p.active ? '' : ' · candidat'))));
  const byId = new Map(products.map(p => [p.id, p]));
  const bySku = new Map(products.map(p => [p.sku, p]));
  const posRows = list(report.rows).map(row => {
    const product = input(byId.get(row.product_id)?.sku, 'text', { list: 'products', 'aria-label': 'Cod intern pentru poziția ' + row.row_no });
    const kind = choice(classes, row.classification);
    const effect = choice(effects, row.stock_effect);
    const reason = input(row.stock_effect_reason, 'text', { 'aria-label': 'Motiv pentru poziția ' + row.row_no });
    const consumed = input(row.consumption_day, 'date', { 'aria-label': 'Zi consum pentru poziția ' + row.row_no });
    const vat = numeric(row.vat_ron, { 'aria-label': 'TVA pentru poziția ' + row.row_no });
    const alias = check();
    const stockItem = choice(bottles, null, 'Folosește rețeta publicată');
    stockItem.setAttribute('aria-label', 'O bucată din stoc pentru poziția ' + row.row_no);
    function suggestSale() {
      if (!fromPhoto || !bySku.get(product.value.trim()) || Number(row.quantity) <= 0 || Number(row.gross_ron) < 0 || kind.value !== 'unresolved') return;
      kind.value = 'commercial';
      effect.value = 'consume';
      consumed.value = row.business_day;
    }
    product.addEventListener('change', suggestSale);
    suggestSale();
    effect.addEventListener('change', () => { consumed.value = effect.value === 'consume' ? row.business_day : ''; });
    return { row, render: editable ? [
      row.business_day, row.external_product_code, row.quantity, money(row.gross_ron), vat, product, kind, effect, consumed, reason, alias, stockItem,
    ] : [
      row.business_day, row.external_product_code, row.quantity, money(row.gross_ron), money(row.vat_ron),
      byId.get(row.product_id)?.name, classes.find(([key]) => key === row.classification)?.[1],
      effects.find(([key]) => key === row.stock_effect)?.[1], row.consumption_day, row.stock_effect_reason,
    ], read: () => {
      const match = bySku.get(product.value.trim());
      if (product.value.trim() && !match) throw Error('Cod intern necunoscut la poziția ' + row.row_no + '.');
      return { id: row.id, product_id: match?.id ?? null, classification: kind.value, stock_effect: effect.value,
        reason: reason.value, consumption_day: optional(consumed), vat_ron: optional(vat), save_alias: alias.checked, stock_item_id: optional(stockItem) };
    } };
  });
  const days = list(report.days).map(day => {
    const zero = check(day.declared_zero);
    const gross = numeric(day.commercial_gross_control_ron, { 'aria-label': 'Control brut ' + day.business_day });
    const vat = numeric(day.commercial_vat_control_ron, { 'aria-label': 'Control TVA ' + day.business_day });
    const note = input(day.control_note, 'text', { 'aria-label': 'Notă control ' + day.business_day });
    return { render: editable ? [day.business_day, zero, gross, vat, note] :
      [day.business_day, day.declared_zero ? 'Da' : 'Nu', money(day.commercial_gross_control_ron), money(day.commercial_vat_control_ron),
        day.control_note, report.status === 'validated' && !day.posted ? app.button('Înregistrează consumul', async () => {
          await app.write('sales.post', { id, day: day.business_day });
          await app.refresh();
          app.message('Consumul zilei a fost înregistrat.');
        }) : day.posted ? 'Înregistrat' : '—'],
      read: () => ({ day: day.business_day, declared_zero: zero.checked, gross: optional(gross), vat: optional(vat), note: note.value }) };
  });
  const replace = check();
  const reason = input('');
  const approval = check();
  const category = choice(classes, 'unresolved');
  const treatment = choice(effects, 'review');
  const bulkReason = input('');
  const page = h('div');
  const pageLabel = h('span');
  let index = 0;
  function showPage(offset) {
    index = Math.max(0, Math.min(Math.ceil(posRows.length / 50) - 1, index + offset));
    pageLabel.textContent = 'Pagina ' + (index + 1) + ' din ' + Math.max(1, Math.ceil(posRows.length / 50));
    page.replaceChildren(table(['Zi','Cod POS','Cantitate','Brut','TVA','Produs','Clasă','Stoc','Zi consum','Motiv',
      ...(editable ? ['Reține codul', '1 buc. din stoc (asociere nouă)'] : [])], posRows.slice(index * 50, (index + 1) * 50).map(r => r.render)));
  }
  showPage(0);
  const save = () => app.write('sales.review', { id, rows: posRows.map(r => r.read()), days: days.map(d => d.read()) });
  return h('div', {},
    panel(report.provider, h('p', {}, report.period_start + ' – ' + report.period_end + ' · ' + status(report.status)),
      actions(app.button('Înapoi la importuri', () => app.go('sales')), viewPhoto), source),
    panel('Poziții', codes,
      editable && details('Clasifică pozițiile încă neverificate', group(field('Clasă', category), field('Tratament stoc', treatment), field('Motiv', bulkReason)),
        actions(app.button('Aplică', () => {
          for (const { row, render } of posRows) {
            if (render[6].value !== 'unresolved') continue;
            render[6].value = category.value;
            render[7].value = treatment.value;
            render[8].value = treatment.value === 'consume' ? row.business_day : '';
            render[9].value = bulkReason.value;
          }
        }))),
      actions(app.button('Pagina precedentă', () => showPage(-1)), pageLabel, app.button('Pagina următoare', () => showPage(1))), page),
    panel('Controlul zilelor', table(['Zi','Vânzări zero','Control brut','Control TVA','Notă', ...(editable ? [] : ['Consum'])], days.map(d => d.render)),
      editable && actions(app.button('Salvează revizia', async () => { await save(); app.message('Revizia a fost salvată.'); }))),
    editable && panel('Descarcă vânzările din stoc', group(field(fromPhoto ? 'Raportul este de la închidere. Am verificat produsele, cantitățile și totalurile.' : 'Am verificat produsele, cantitățile și totalurile.', approval),
      field('Înlocuiește zilele aprobate anterior', replace), field('Motiv de înlocuire', reason)),
      actions(app.button('Confirmă vânzările și scade din stoc', async () => {
        if (!approval.checked) throw Error('Confirmă că ai verificat raportul.');
        const dayRows = days.map(d => d.read());
        if (fromPhoto) for (const day of dayRows) {
          if (day.gross == null && !day.note.trim()) day.note = 'Pozițiile au fost confirmate din fotografia de închidere.';
        }
        await app.write('sales.approve_post', { id, rows: posRows.map(r => r.read()), days: dayRows, replace: replace.checked, reason: reason.value });
        await app.refresh();
        app.message('Vânzările au fost înregistrate și scăzute din stoc.');
      }, true))));
}
