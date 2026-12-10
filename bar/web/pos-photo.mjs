import { actions, check, field, group, h, input, list, localDay, numeric, optional, panel, table, upload } from './ui.mjs';
import { hasInvoiceFilename, looksLikeInvoice, matchPhotoProduct, parsePhotoText } from './pos-photo-parse.mjs';

const cdn = 'https://cdn.jsdelivr.net/npm/';
const workerOptions = {
  workerPath: cdn + 'tesseract.js@7.0.0/dist/worker.min.js',
  corePath: cdn + 'tesseract.js-core@7.0.0',
  langPath: cdn + '@tesseract.js-data/ron@1.0.0/4.0.0_best_int',
  cacheMethod: 'none',
};

async function preparePhoto(file) {
  if (!file || file.size === 0) throw Error('Alege o fotografie POS.');
  const url = URL.createObjectURL(file);
  try {
    const source = new Image();
    source.src = url;
    await source.decode();
    const scale = Math.min(1, 3200 / Math.max(source.naturalWidth, source.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(source.naturalWidth * scale);
    canvas.height = Math.round(source.naturalHeight * scale);
    const context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(Error('Fotografia nu s-a putut pregăti.')), 'image/jpeg', 0.9);
    });
  } catch {
    throw Error('Fotografia nu poate fi deschisă. Încearcă o imagine JPEG sau PNG.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function recognize(file) {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('ron', 1, workerOptions);
  try {
    await worker.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
    const result = await worker.recognize(file);
    return result.data.text;
  } finally {
    await worker.terminate();
  }
}

export function photoImport(app, catalog) {
  const products = list(catalog.products);
  const bySku = new Map(products.map(p => [p.sku, p]));
  const file = input(null, 'file', { accept: 'image/*' });
  const provider = input('', 'text', { maxlength: 100, placeholder: 'Denumire sistem POS' });
  const latestDay = localDay();
  const day = input(latestDay, 'date', { max: latestDay });
  const verified = check();
  const picture = h('img', { class: 'pos-photo-preview', alt: 'Fotografia raportului POS', hidden: true });
  const editor = h('div', { hidden: true });
  const invoiceSwitch = h('div', { hidden: true });
  let isInvoice = false;
  const positionBody = h('div');
  const recognized = h('textarea', { rows: '5', readonly: true });
  const rows = [];
  let photo;
  const scan = app.button('Citește fotografia', () => loadPhoto(true), true);
  const manual = app.button('Introdu pozițiile manual', () => loadPhoto(false));
  function showRows() {
    editor.hidden = false;
    positionBody.replaceChildren(table(['Denumire din POS', 'Produs din nomenclator', 'Cantitate', 'Total brut (lei)', 'TVA (lei)', ''],
      rows.map(row => row.cells)));
  }
  function add(data = {}) {
    const label = input(data.label, 'text', { 'aria-label': 'Denumire din POS' });
    const sku = input(matchPhotoProduct(data.label, products)?.sku, 'text', { list: 'photo-products', 'aria-label': 'Cod intern produs' });
    const quantity = numeric(data.quantity, { 'aria-label': 'Cantitate' });
    const gross = numeric(data.gross, { 'aria-label': 'Total brut' });
    const vat = numeric(null, { 'aria-label': 'TVA' });
    const row = { cells: [label, sku, quantity, gross, vat], values: { label, sku, quantity, gross, vat } };
    row.cells.push(app.button('Elimină', () => {
      rows.splice(rows.indexOf(row), 1);
      verified.checked = false;
      showRows();
    }));
    for (const cell of Object.values(row.values)) cell.addEventListener('input', () => { verified.checked = false; });
    rows.push(row);
  }
  function flagInvoice(selected) {
    isInvoice = true;
    rows.length = 0;
    editor.hidden = true;
    verified.checked = false;
    invoiceSwitch.replaceChildren(h('p', {}, 'Fotografia pare să fie o factură de furnizor. Deschide-o în Facturi.'),
      actions(app.button('Deschide imaginea în Facturi', () => app.openInvoiceFile(selected), true)));
    invoiceSwitch.hidden = false;
  }
  file.addEventListener('change', () => {
    photo = undefined;
    isInvoice = false;
    invoiceSwitch.hidden = true;
    invoiceSwitch.replaceChildren();
    scan.disabled = manual.disabled = false;
    rows.length = 0;
    picture.hidden = true;
    picture.removeAttribute('src');
    recognized.value = '';
    editor.hidden = true;
    verified.checked = false;
    const selected = file.files[0];
    if (selected && hasInvoiceFilename(selected.name)) {
      flagInvoice(selected);
      scan.disabled = manual.disabled = true;
    }
  });
  async function loadPhoto(runRecognition) {
    if (file.disabled || isInvoice) return;
    file.disabled = scan.disabled = manual.disabled = true;
    try {
      await openPhoto(runRecognition);
    } finally {
      file.disabled = false;
      manual.disabled = isInvoice;
      scan.disabled = isInvoice || editor.hidden === false && recognized.value !== '';
    }
  }
  async function openPhoto(runRecognition) {
    const selected = file.files[0];
    const prepared = await preparePhoto(selected);
    if (selected !== file.files[0]) return;
    photo = prepared;
    picture.src = 'data:image/jpeg;base64,' + await upload(prepared);
    picture.hidden = false;
    if (runRecognition) {
      app.message('Se citește fotografia POS…');
      const text = await recognize(prepared).catch(() => null);
      if (selected !== file.files[0]) return;
      if (text == null) {
        if (!rows.length) add();
        showRows();
        app.message('Citirea automată nu a reușit. Poți continua manual din fotografie.', true);
        return;
      }
      if (looksLikeInvoice(text)) {
        flagInvoice(selected);
        app.message('Imaginea a fost identificată ca factură de furnizor.');
        return;
      }
      recognized.value = text;
      rows.length = 0;
      parsePhotoText(text).slice(0, 300).forEach(add);
      app.message(rows.length ? 'Verifică fiecare poziție și totalurile din fotografie.' : 'Nu au fost găsite poziții clare. Verifică textul citit și adaugă-le manual.');
    }
    if (!rows.length) add();
    verified.checked = false;
    showRows();
  }
  async function save() {
    if (isInvoice || !verified.checked || !rows.length || !photo) throw Error('Verifică pozițiile din poză și confirmă lista.');
    if (!day.value || day.value > latestDay || !provider.value.trim()) throw Error('Completează ziua de vânzări și denumirea POS.');
    const payload = rows.map(({ values }, i) => {
      const match = bySku.get(values.sku.value.trim());
      if (values.sku.value.trim() && !match) throw Error('Poziția ' + (i + 1) + ' are un cod intern necunoscut.');
      if (!values.label.value.trim() || values.quantity.value === '' || values.gross.value === '') {
        throw Error('Completează denumirea, cantitatea și brutul real la poziția ' + (i + 1) + '.');
      }
      return { row_no: i + 1, business_day: day.value, external_product_code: values.label.value.trim(),
        product_id: match?.id ?? null, quantity: values.quantity.value, gross_ron: values.gross.value, vat_ron: optional(values.vat) };
    });
    const id = await app.write('sales.stage', { provider: provider.value.trim(), media_type: 'image/jpeg', file: await upload(photo), rows: payload });
    app.go('report', id);
  }
  editor.append(h('datalist', { id: 'photo-products' }, products.map(p => h('option', { value: p.sku }, p.name))),
    positionBody, actions(app.button('Adaugă poziție', () => { add(); verified.checked = false; showRows(); })),
    h('details', {}, h('summary', {}, 'Textul citit automat'), field('Text', recognized)),
    field('Am confruntat cantitățile și sumele cu fotografia', verified), actions(app.button('Salvează pentru revizie', save, true)));
  return panel('Fotografie raport de vânzări',
    h('p', {}, 'Fotografiază raportul pe produse după închiderea casei, cu denumirile, cantitățile și valorile brute. Poți confirma poza în aceeași seară sau poți încărca mai târziu câte o poză pentru fiecare zi.'),
    group(field('Fotografie', file), field('Zi de vânzări', day), field('Sistem POS', provider)),
    actions(scan, manual, app.button('Încarcă o factură', () => app.go('invoices'))),
    invoiceSwitch, picture, editor);
}
