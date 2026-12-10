import { invoicePieceCount, stockUnitLabel } from './invoice-units.mjs';
import { actions, check, choice, details, field, group, h, input, list, localDay,
  money, numeric, optional, panel, status, table, upload } from './ui.mjs';

const lineKinds = [['unclassified','De încadrat'], ['stock','Stoc'], ['expense','Cheltuială'],
  ['deposit','Garanție'], ['discount','Discount'], ['stock_return','Retur stoc']];

function invoiceMedia(file) {
  if (file && (file.type === 'image/jpeg' || /\.jpe?g$/i.test(file.name))) return 'image/jpeg';
  if (file && (file.type === 'application/pdf' || /\.pdf$/i.test(file.name))) return 'application/pdf';
  throw Error('Alege o factură PDF sau JPG de până la 3 MiB.');
}

function editor(app, items, existing) {
  const materials = list(items).map(i => [i.id, i.name + ' · ' + stockUnitLabel(i.base_unit)]);
  const unitByItem = new Map(list(items).map(item => [item.id, item.base_unit]));
  const fields = {
    supplier_name: ['Furnizor', input(existing?.legal_name)], supplier_tax: ['CUI furnizor', input(existing?.tax_id_normalized)],
    number: ['Număr factură', input(existing?.invoice_number)], date: ['Data facturii', input(existing?.invoice_date, 'date')],
    due: ['Scadență', input(existing?.due_date, 'date')], net: ['Net (lei)', numeric(existing?.net_total)],
    tax: ['TVA (lei)', numeric(existing?.tax_total)], gross: ['Brut (lei)', numeric(existing?.gross_total)],
  };
  if (existing) {
    fields.supplier_name[1].disabled = true;
    fields.supplier_tax[1].disabled = true;
  }
  const lines = h('div');
  function add(data = {}) {
    const rowFields = {
      description: ['Descriere', input(data.description)], quantity_document: ['Cantitate facturată', numeric(data.quantity_document)],
      unit_document: ['Unitate document', input(data.unit_document)], net_amount: ['Net (lei)', numeric(data.net_amount)],
      tax_amount: ['TVA (lei)', numeric(data.tax_amount)], vat_rate: ['Cotă TVA (%)', numeric(data.vat_rate, { min: 0, max: 100 })],
      recoverable_tax_amount: ['TVA deductibil (lei)', numeric(data.recoverable_tax_amount)],
      line_kind: ['Încadrare', choice(lineKinds, data.line_kind ?? 'unclassified')],
      stock_item_id: ['Materie primă', choice(materials, data.stock_item_id, 'Selectează dacă intră în stoc')],
      quantity_base: ['Cantitate pentru gestiune', numeric(data.quantity_base)],
    };
    const material = rowFields.stock_item_id[1];
    const kind = rowFields.line_kind[1];
    const stockQuantity = rowFields.quantity_base[1];
    const description = rowFields.description[1];
    const documentQuantity = rowFields.quantity_document[1];
    const documentUnit = rowFields.unit_document[1];
    const quantityLabel = h('span');
    const conversion = h('p');
    const inputs = Object.entries(rowFields).map(([key, [title, node]]) =>
      field(key === 'quantity_base' ? quantityLabel : title, node));
    const position = details(data.description || 'Poziție nouă', conversion, group(inputs));
    const label = position.querySelector('summary');
    let lastSuggested;
    function suggest() {
      const unit = unitByItem.get(material.value);
      if (material.value && kind.value === 'unclassified') kind.value = 'stock';
      const usesStock = ['stock', 'stock_return'].includes(kind.value);
      const count = ['deposit','expense','discount'].includes(kind.value) ? null :
        invoicePieceCount(documentQuantity.value, documentUnit.value, description.value);
      quantityLabel.textContent = 'Cantitate pentru gestiune' + (unit ? ' (' + stockUnitLabel(unit) + ')' : '');
      stockQuantity.step = unit === 'pcs' ? '1' : 'any';
      label.textContent = (description.value || 'Poziție nouă') + (count == null ? '' : ' · ' + count + ' buc.');
      conversion.textContent = count == null ? '' : 'Echivalent în bucăți: ' + count;
      conversion.hidden = count == null;
      if (stockQuantity.value === '' || stockQuantity.value === lastSuggested) {
        lastSuggested = usesStock && unit === 'pcs' && count != null ? String(count) : '';
        stockQuantity.value = lastSuggested;
      }
    }
    for (const control of [description, documentQuantity, documentUnit, material, kind]) {
      control.addEventListener('change', suggest);
    }
    suggest();
    position.open = !data.description;
    position.append(actions(app.button('Elimină poziția', () => position.remove())));
    position.read = () => {
      const row = Object.fromEntries(Object.entries(rowFields).map(([key, [, node]]) => [key, optional(node)]));
      for (const key of ['description','quantity_document','unit_document','net_amount','tax_amount']) {
        if (row[key] == null || !row[key].trim()) throw Error('Completează descrierea, cantitatea, unitatea, netul și TVA-ul fiecărei poziții.');
      }
      if (['stock', 'stock_return'].includes(row.line_kind) && unitByItem.get(row.stock_item_id) === 'pcs' &&
          row.quantity_base != null && !Number.isSafeInteger(Number(row.quantity_base))) {
        throw Error('Cantitatea pentru gestiune trebuie să fie un număr întreg de bucăți.');
      }
      return row;
    };
    lines.append(position);
  }
  list(existing?.lines).forEach(add);
  if (!lines.children.length) add();
  function fill(invoice) {
    for (const [key, [, node]] of Object.entries(fields)) node.value = invoice[key] ?? '';
    lines.replaceChildren();
    list(invoice.lines).forEach(add);
    if (!lines.children.length) add();
  }
  const read = () => {
    const data = Object.fromEntries(Object.entries(fields).map(([key, [, node]]) => [key, optional(node)]));
    for (const key of ['supplier_name','supplier_tax','number','date','net','tax','gross']) {
      if (data[key] == null || !data[key].trim()) throw Error('Completează furnizorul, numărul, data și totalurile facturii.');
    }
    return { ...data, id: existing?.id, lines: [...lines.children].map(node => node.read()) };
  };
  return { fill, read, view: h('div', {}, group(Object.values(fields).map(([label, node]) => field(label, node))),
    h('h3', {}, 'Linii factură'), h('p', {}, 'În gestiune, băuturile ambalate se numără la sticlă, doză sau PET, în bucăți.'), lines, actions(app.button('Adaugă poziție', () => add()))) };
}

function deliveryConfirmation(app, getInvoice, after) {
  const day = input(localDay(), 'date', { max: localDay() });
  const hour = input(new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Bucharest', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date()), 'time');
  const zero = check();
  return details('Recepționează marfa integral', group(field('Data primirii', day), field('Ora primirii', hour)),
    field('Confirm că articolele fără inventar de deschidere aveau stoc zero înainte de primire', zero),
    actions(app.button('Confirmă factura și intrarea în stoc', async () => {
      if (!day.value || !hour.value) throw Error('Completează data și ora primirii.');
      const invoice = await getInvoice();
      const result = await app.write('invoice.receive', { ...invoice, at: day.value + 'T' + hour.value, zero_opening: zero.checked });
      await after(result);
    }, true)));
}

export async function invoices(app, referenceId, forwardedFile) {
  const [data, items] = await Promise.all([app.read('invoices'), app.read('stock')]);
  const file = input(null, 'file', { accept: '.pdf,.jpg,.jpeg,application/pdf,image/jpeg' });
  let selected = forwardedFile;
  const fileName = h('p', {}, selected ? 'Fișier selectat: ' + selected.name : '');
  const extractionStatus = h('p', { role: 'status', hidden: true });
  file.addEventListener('change', () => {
    selected = file.files[0];
    fileName.textContent = selected ? 'Fișier selectat: ' + selected.name : '';
    extractionStatus.hidden = true;
  });
  const draft = editor(app, items);
  const references = list(data.evidence);
  const reference = choice(references.map(i => [i.id, i.legal_name + ' · ' + i.invoice_number]), referenceId,
    'Alege referința aceleiași facturi');
  async function fillReference() {
    if (!reference.value) throw Error('Alege referința aceleiași facturi.');
    const values = await app.read('invoice-reference', reference.value);
    if (!values?.lines?.length) throw Error('Referința nu are poziții disponibile.');
    draft.fill(values);
  }
  if (referenceId && reference.value) await fillReference();
  async function getInvoice() {
    const values = draft.read();
    const current = selected;
    values.media_type = invoiceMedia(current);
    values.file = await upload(current);
    return values;
  }
  const form = details('Datele și pozițiile facturii', draft.view,
    actions(app.button('Salvează ciorna și originalul', async () => {
      app.go('invoice', await app.write('invoice.save', await getInvoice()));
    })),
    deliveryConfirmation(app, getInvoice, ({ invoice }) => app.go('invoice', invoice)));
  form.open = Boolean(referenceId);
  const referencePanel = details('Preia datele dintr-o referință de cost',
      field('Referință', reference), actions(app.button('Completează din referință', async () => {
        await fillReference();
        form.open = true;
        app.message('Datele au fost preluate din referință. Confruntă-le cu originalul, apoi verifică încadrarea și TVA-ul deductibil.');
      })), h('p', {}, 'Alege referința doar dacă numărul facturii coincide cu originalul.'));
  const uploadTitle = panel('Intrare în stoc din factură',
    field('Fișier original (max. 3 MiB)', file), fileName,
    actions(app.button('Extrage cu AI', async () => {
      const current = selected;
      const media = invoiceMedia(current);
      if (current.size === 0 || current.size > 3 * 1024 * 1024) throw Error('Alege un document de până la 3 MiB.');
      extractionStatus.hidden = false;
      extractionStatus.textContent = 'Verific dacă factura a mai fost citită…';
      try {
        const match = await app.matchInvoiceScan(current).catch(() => null);
        if (current !== selected) throw Error('Fișierul a fost schimbat. Pornește extracția pentru noul fișier.');
        if (!match) extractionStatus.textContent = 'Se citește factura cu AI. Cererea se oprește după 55 de secunde.';
        const extracted = match ?? await app.interpret(await upload(current), media);
        if (current !== selected) throw Error('Fișierul a fost schimbat. Pornește extracția pentru noul fișier.');
        if (!extracted?.lines?.length) throw Error('Documentul nu are poziții disponibile.');
        draft.fill(extracted);
        form.open = true;
        extractionStatus.textContent = match ? 'Scanare recunoscută. Am completat factura din referința existentă.' :
          'Factura a fost citită. Verifică pozițiile și totalurile față de original înainte de salvare.';
      } catch (error) {
        if (current === selected) {
          extractionStatus.textContent = error.message;
          if (references.length) referencePanel.open = true;
        }
        throw error;
      }
    }, true)), extractionStatus,
    references.length > 0 && referencePanel,
    form);

  return h('div', {}, uploadTitle,
    panel('Facturi înregistrate', table(['Furnizor','Factură','Dată','Brut','Stare'], list(data.invoices).map(i => [
      i.legal_name, app.button(i.invoice_number, () => app.go('invoice', i.id)), i.invoice_date, money(i.gross_total), status(i.status),
    ]))),
    panel('Referințe de cost', table(['Furnizor','Factură','Dată','Brut','Stare'], references.map(i => [
      i.legal_name, app.button(i.invoice_number, () => app.go('evidence', i.id)), i.invoice_date, money(i.gross_total), status(i.status),
    ]), 'Nicio referință de cost.')));
}
async function download(app, id) {
  const document = await app.read('document', id);
  if (!document) throw Error('Originalul nu este arhivat în Bar.');
  const bytes = Uint8Array.from(atob(document.body), c => c.charCodeAt(0));
  const blob = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
  const extension = document.type === 'image/jpeg' ? '.jpg' : '.pdf';
  h('a', { href: blob, download: 'factura-originala' + extension }).click();
  setTimeout(() => URL.revokeObjectURL(blob), 5000);
}
export async function invoice(app, id) {
  const [data, items] = await Promise.all([app.read('invoice', id), app.read('stock')]);
  if (!data) throw Error('Factură inexistentă.');
  const back = app.button('Înapoi la facturi', () => app.go('invoices'));
  const original = app.button('Descarcă originalul', () => download(app, data.document_id));
  if (data.status !== 'draft') return panel(data.legal_name + ' · ' + data.invoice_number,
    h('p', {}, status(data.status) + ' · ' + money(data.gross_total)),
    table(['Poziție','Cantitate','Unitate','Net','TVA','Încadrare'], list(data.lines).map(l =>
      [l.description,l.quantity_document,l.unit_document,money(l.net_amount),money(l.tax_amount),
        lineKinds.find(([kind]) => kind === l.line_kind)?.[1]])), actions(back, original,
        app.button('Vezi cantitățile rămase de primit', () => app.go('receipts', id))),
    data.status === 'validated' && deliveryConfirmation(app, () => ({ id }), async result => {
      await app.refresh();
      app.message(result.received ? 'Marfa a intrat în stoc.' : 'Factura nu mai are marfă de recepționat.');
    }));
  const draft = editor(app, items, data);
  async function save(validate) {
    await app.write('invoice.save', draft.read());
    if (validate) {
      await app.write('invoice.validate', { id });
      await app.refresh();
    }
    app.message(validate ? 'Factura este validată și disponibilă pentru recepție.' : 'Ciorna a fost salvată.');
  }
  return panel(data.legal_name + ' · ' + data.invoice_number, actions(back, original), draft.view,
    actions(app.button('Salvează ciorna', () => save(false)), app.button('Validează pentru recepție parțială', () => save(true))),
    deliveryConfirmation(app, draft.read, async result => {
      await app.refresh();
      app.message(result.received ? 'Marfa a intrat în stoc.' : 'Factura nu are poziții de stoc rămase.');
    }));
}
export async function evidence(app, id) {
  const data = await app.read('evidence', id);
  return panel('Pozițiile documentului de referință', h('p', {}, 'Valorile sunt dovezi de cost în revizie. Recepția se înregistrează pe baza facturii validate și a cantității primite.'),
    table(['Descriere','Cantitate','Unitate','Net','TVA','Mapare'], list(data?.lines)
      .map(l => [l.description,l.document_qty,l.document_unit,money(l.net_ron),money(l.tax_ron),l.mapping_note || 'De verificat'])),
    actions(app.button('Înapoi la facturi', () => app.go('invoices')),
      app.button('Folosește referința pentru o factură', () => app.go('invoices', id), true)));
}
