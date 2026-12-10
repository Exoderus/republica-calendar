import { stockUnitLabel } from './invoice-units.mjs';
import { actions, check, choice, details, field, group, h, input, list, localDay, materialChoices,
  money, numeric, optional, panel, status, table } from './ui.mjs';

export async function catalog(app) {
  const [data, stock] = await Promise.all([app.read('catalog'), app.read('stock')]);
  const products = list(data.products);
  const versions = list(data.recipes);
  const specs = list(data.specifications);
  const search = input('', 'search', { placeholder: 'Denumire, categorie sau cod' });
  const result = h('div');
  function filter() {
    const term = search.value.toLocaleLowerCase('ro').trim();
    result.replaceChildren(table(['Produs', 'Categorie', 'Cod', 'Stare', 'Rețete și acțiuni'], products
      .filter(p => [p.name, p.category, p.sku].some(s => s.toLocaleLowerCase('ro').includes(term)))
      .map(p => {
        const recipes = versions.filter(r => r.product_id === p.id);
        const kind = choice([['direct','Vânzare directă'], ['prepared','Preparat'], ['combo','Pachet'],
          ['modifier','Opțiune']], p.kind, 'Tip produs');
        return [p.name, p.category, p.sku, p.active ? 'Activ' : 'Candidat', actions(
          recipes.map(r => app.button('V' + r.version_no + ' · ' + status(r.status), () => app.go('recipe', r.id))),
          app.financeAccess() && !p.active && [kind, app.button('Activează produsul', async () => {
            if (!kind.value) throw Error('Alege tipul produsului verificat.');
            await app.write('catalog.product.enable', { id: p.id, kind: kind.value });
            p.active = true;
            p.kind = kind.value;
            filter();
            app.message('Produsul este activ. Rețeta intră în consum după publicare.');
          })],
          app.financeAccess() && p.active && !recipes.some(r => r.status === 'draft') &&
            app.button('Ciornă nouă', async () => app.go('recipe', await app.write('recipe.create', { product: p.id }))))];
      }), 'Niciun produs găsit.'));
  }
  search.addEventListener('input', filter);
  filter();
  const stockNames = new Map();
  for (const item of list(stock)) {
    const key = item.name.trim().toLocaleLowerCase('ro');
    stockNames.set(key, [...(stockNames.get(key) ?? []), item]);
  }
  const duplicates = [...stockNames.values()].filter(items => items.length > 1).flat();
  const materials = panel('Denumiri de materii prime de verificat', table(['Denumire', 'Cod', 'Unitate', 'Denumire confirmată'],
    duplicates.map(item => {
      const proposed = input(item.name, 'text', { 'aria-label': 'Denumire pentru ' + item.sku });
      return [item.name, item.sku, item.base_unit, app.financeAccess() ? actions(proposed, app.button('Salvează', async () => {
        if (!proposed.value.trim()) throw Error('Completează denumirea confirmată.');
        await app.write('catalog.stock.rename', { id: item.id, name: proposed.value, expected: item.name });
        await app.refresh();
        app.message('Denumirea a fost actualizată.');
      })) : '—'];
    }), 'Nu există denumiri duplicate în nomenclator.'));
  const candidates = list(stock).filter(i => !i.active);
  const material = choice(candidates.map(i => [i.id, i.name + ' · ' + i.base_unit + ' · ' + i.sku]), null, 'Alege materia primă verificată');
  return h('div', {}, app.financeAccess() && candidates.length > 0 && details('Activează materii prime verificate',
    h('p', {}, 'Verifică denumirea, codul și unitatea de bază înainte de activare.'),
    field('Materie primă', material),
    actions(app.button('Activează materia primă', async () => {
      if (!material.value) throw Error('Alege materia primă verificată.');
      const selected = material.selectedOptions[0];
      await app.write('catalog.stock.enable', { id: material.value });
      selected.remove();
      app.message('Materia primă este activă și disponibilă pentru inventarul de deschidere.');
    }))),
    panel('Produse comerciale', field('Caută în nomenclator', search), result), materials,
    panel('Specificații din rețetarul V3', table(['Specificație', 'Pagină', 'Componente', 'Neasociate', 'De verificat'],
      specs.map(s => [app.button(s.source_name, () => app.go('spec', s.id)), s.source_page, s.components,
        s.unmapped_components, s.candidate_components + s.special_handling_components > 0 ? 'Verifică detaliile' : '—']))));
}

export async function specification(app, id) {
  const [spec, catalog, stock] = await Promise.all([app.read('spec', id), app.read('catalog'), app.read('stock')]);
  if (!spec) throw Error('Specificație inexistentă.');
  const editable = spec.status === 'draft' && app.financeAccess();
  const product = choice(list(catalog.products).filter(p => p.active).map(p => [p.id, p.name + ' · ' + p.sku]),
    spec.product_id, 'Produs încă neasociat');
  const states = [['unmapped','Neasociat'], ['candidate','Propus'], ['approved','Confirmat'], ['not_stocked','Fără gestiune']];
  const items = materialChoices(stock);
  const rows = list(spec.lines).map(l => {
    const item = choice(items, l.stock_item_id, 'Alege materia primă');
    const state = choice(states, l.mapping_state);
    const note = input(l.review_note, 'text', { 'aria-label': 'Justificare pentru ' + l.ingredient_name });
    return { render: [l.ingredient_name, l.quantity, l.unit, l.notes, ...(editable ? [item, state, note] : [
      items.find(([key]) => key === l.stock_item_id)?.[1], states.find(([key]) => key === l.mapping_state)?.[1], l.review_note,
    ])], read: () => ({ id: l.id, stock_item_id: optional(item), state: state.value, note: note.value }) };
  });
  return panel(spec.source_name,
    h('p', {}, 'Rețetar V3 · pagina ' + spec.source_page + (spec.yield_quantity ? ' · randament ' + spec.yield_quantity + ' ' + spec.yield_unit : '')),
    spec.notes && h('p', {}, spec.notes),
    editable && field('Produs comercial', product),
    table(['Ingredient', 'Cantitate', 'Unitate', 'Sursă', 'Materie primă', 'Mapare', 'Justificare'], rows.map(r => r.render)),
    actions(app.button('Înapoi la nomenclator', () => app.go('catalog')),
      editable && app.button('Salvează maparea', async () => {
        await app.write('catalog.spec.map', { id, product: product.value, lines: rows.map(r => r.read()) });
        app.message('Maparea din rețetarul V3 a fost salvată.');
      }, true)));
}

export async function recipe(app, id) {
  const [recipe, items] = await Promise.all([app.read('recipe', id), app.read('stock')]);
  if (!recipe) throw Error('Rețetă inexistentă.');
  const editable = recipe.status === 'draft' && app.financeAccess();
  if (!editable) return panel(recipe.name, h('p', {}, status(recipe.status)),
    table(['Ingredient', 'Cantitate', 'Unitate'], list(recipe.lines).map(l => [l.name, l.quantity_base, l.unit])));
  const choices = materialChoices(items);
  const lines = h('div');
  const approval = check();
  const day = input(localDay(), 'date', { min: localDay() });
  function add(item = {}) {
    const material = choice(choices, item.stock_item_id, 'Selectează');
    const quantity = numeric(item.quantity_base, { min: 0 });
    const row = group(field('Materie primă și unitate de bază', material), field('Cantitate per produs', quantity));
    row.append(app.button('Elimină', () => row.remove()));
    row.read = () => ({ stock_item_id: material.value, quantity_base: quantity.value });
    lines.append(row);
  }
  list(recipe.lines).forEach(add);
  async function save(publish) {
    if (publish && !approval.checked) throw Error('Confirmă verificarea rețetei înainte de publicare.');
    await app.write(publish ? 'recipe.publish' : 'recipe.save', {
      id, product: recipe.product_id, day: day.value, lines: [...lines.children].map(row => row.read()),
    });
    if (publish) await app.refresh();
    app.message(publish ? 'Versiunea este publicată de la data aleasă.' : 'Ciorna a fost salvată.');
  }
  const sources = list((await app.read('catalog')).specifications).filter(s => s.product_id === recipe.product_id);
  return panel(recipe.name, h('p', {}, 'Verifică ingredientele și cantitățile în unitățile de bază.'),
    sources.length && actions(sources.map(s => app.button('V3 · ' + s.source_name, () => app.go('spec', s.id)))),
    lines, actions(app.button('Adaugă ingredient', () => add()), app.button('Salvează ciorna', () => save(false))),
    group(field('Valabilă din', day), field('Am confruntat cantitățile cu rețeta confirmată', approval)),
    actions(app.button('Publică versiunea', () => save(true), true)));
}

export async function inventory(app, countToReview) {
  const [data, counts] = await Promise.all([app.read('stock'), app.read('counts')]);
  const items = list(data);
  const search = input('', 'search', { placeholder: 'Denumire sau cod' });
  const low = check();
  const display = h('div');
  const shortage = i => i.quantity != null && i.reorder_point != null && Number(i.quantity) <= Number(i.reorder_point);
  const target = i => Math.max(Number(i.safety_stock ?? 0), Number(i.reorder_point ?? 0));
  function refresh() {
    const term = search.value.trim().toLocaleLowerCase('ro');
    const columns = ['Materie primă', 'Stoc', 'Prag / rezervă', 'Aprovizionare'];
    if (app.financeAccess()) columns.push('Valoare');
    display.replaceChildren(table(columns, items.filter(i => i.active && (!low.checked || shortage(i))
      && [i.name, i.sku].some(s => s.toLocaleLowerCase('ro').includes(term)))
      .map(i => {
        const thresholds = details(i.reorder_point == null ? 'Configurează' : i.reorder_point + ' / ' + (i.safety_stock ?? '—'));
        thresholds.append(h('div', {},
          ...thresholdForm(app, i)));
        const row = [i.name, i.quantity == null ? 'Neinventariat' : i.quantity + ' ' + i.base_unit,
          thresholds, shortage(i) ? Math.max(0, target(i) - Number(i.quantity)) + ' ' + i.base_unit : '—'];
        if (app.financeAccess()) row.push(money(i.value_ron));
        return row;
      }), items.some(i => i.active) ? 'Niciun articol nu corespunde filtrului.' : 'Stocul va apărea aici după confirmarea inventarului sau a unei facturi.'));
  }
  search.addEventListener('input', refresh);
  low.addEventListener('change', refresh);
  refresh();
  const lines = h('div');
  const countedDay = input(localDay(), 'date', { max: localDay() });
  const countedTime = input(new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Bucharest', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date()), 'time');
  const eligible = items.filter(i => i.quantity == null)
    .map(i => [i.id, i.name + ' · ' + stockUnitLabel(i.base_unit) + ' · ' + i.sku]);
  const searchable = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('ro').trim();
  const unitByItem = new Map(items.map(item => [item.id, item.base_unit]));
  const countId = crypto.randomUUID();
  function add() {
    const material = choice(eligible, null, 'Alege articolul numărat');
    const articleSearch = input('', 'search', { placeholder: 'Denumire sau cod' });
    articleSearch.addEventListener('input', () => {
      const term = searchable(articleSearch.value);
      const selected = material.value;
      const matches = eligible.filter(([id, label]) => id === selected || searchable(label).includes(term));
      material.replaceChildren(...choice(matches, null,
        matches.length ? 'Alege articolul numărat' : 'Niciun articol găsit').children);
      material.value = selected;
    });
    const amount = numeric('', { min: 0 });
    const value = numeric('', { min: 0 });
    const proof = input('');
    const countLabel = h('span', {}, 'Cantitate numărată');
    material.addEventListener('change', () => {
      const unit = unitByItem.get(material.value);
      countLabel.textContent = unit ? 'Cantitate numărată (' + stockUnitLabel(unit) + ')' : 'Cantitate numărată';
      amount.step = unit === 'pcs' ? '1' : 'any';
    });
    const article = h('div', {}, field('Caută articolul', articleSearch), field('Articol din stoc', material));
    const row = group(article, field(countLabel, amount),
      app.financeAccess() && [field('Valoare de deschidere (lei, opțional)', value), field('Dovadă cost (opțional)', proof)]);
    row.append(app.button('Elimină', () => row.remove()));
    row.read = () => {
      if (!material.value || amount.value === '') throw Error('Completează materia primă și cantitatea fiecărei poziții.');
      if (!amount.checkValidity()) throw Error('Introdu cantitatea în unitatea afișată. Bucățile se introduc ca număr întreg.');
      return { stock_item_id: material.value, quantity: amount.value, opening_value_ron: optional(value), cost_evidence: proof.value };
    };
    lines.append(row);
    return articleSearch;
  }
  if (eligible.length) add();
  const countDay = input(localDay(), 'date', { max: localDay() });
  const review = h('div');
  async function reviewCount(row) {
    const data = await app.read('count', row.id);
    countDay.value = localDay(new Date(row.counted_at));
    review.replaceChildren(h('h3', {}, 'Poziții inventariate'),
      table(['Materie primă', 'Cantitate', 'Unitate'], list(data).map(l => [l.name, l.counted_quantity, l.base_unit])),
      row.status === 'draft' && app.financeAccess() && group(field('Zi de deschidere', countDay)),
      row.status === 'draft' && app.financeAccess() && actions(app.button('Confirmă inventarul', async () => {
        await app.write('count.post', { id: row.id, day: countDay.value });
        await app.refresh();
        app.message('Inventarul de deschidere a fost confirmat.');
      }, true)));
  }
  const saved = list(counts).find(row => row.id === countToReview);
  if (saved) await reviewCount(saved);
  return h('div', {}, panel('Stoc și aprovizionare', group(field('Caută materie primă', search), field('Doar sub prag sau la prag', low)), display),
    panel('Inventar de deschidere',
      table(['Data inventarului', 'Stare', 'Detalii'], list(counts).map(c => [
        new Date(c.counted_at).toLocaleString('ro-RO', { timeZone: 'Europe/Bucharest' }), status(c.status),
        app.button('Vezi pozițiile', () => reviewCount(c)),
      ])), review,
      eligible.length === 0 ? h('p', {}, 'Nu mai sunt articole din catalog fără stoc de deschidere.') :
      details('Înregistrează o numărătoare', h('p', {}, 'Alege fiecare articol și introdu cantitatea numărată fizic. Cantitățile intră în stoc la confirmarea inventarului.'), group(field('Data', countedDay), field('Ora României', countedTime)), lines,
        actions(app.button('Adaugă poziție', () => add().focus()), app.button('Salvează numărătoarea', async () => {
          if (!countedDay.value || !countedTime.value) throw Error('Completează data și ora inventarului.');
          const countLines = [...lines.children].map(row => row.read());
          if (!countLines.length) throw Error('Adaugă cel puțin un articol numărat.');
          if (new Set(countLines.map(line => line.stock_item_id)).size !== countLines.length) {
            throw Error('Notează cantitatea totală a fiecărui articol pe o singură poziție.');
          }
          await app.write('count.save', { id: countId, kind: 'opening', at: countedDay.value + 'T' + countedTime.value, lines: countLines });
          app.go('stock', countId);
        }, true)))));
}
function thresholdForm(app, item) {
  const reorder = numeric(item.reorder_point, { min: 0 });
  const safety = numeric(item.safety_stock, { min: 0 });
  return [field('Prag (' + item.base_unit + ')', reorder), field('Rezervă (' + item.base_unit + ')', safety),
    actions(app.button('Salvează', async () => {
      await app.write('stock.thresholds', { id: item.id, reorder: reorder.value, safety: safety.value });
      await app.refresh();
      app.message('Pragurile au fost actualizate.');
    }))];
}

export async function receiving(app, invoiceId) {
  const invoices = list(await app.read('receipt-list'));
  const selected = choice(invoices.map(i => [i.id, i.legal_name + ' · ' + i.invoice_number]), invoiceId, 'Selectează factura validată');
  const body = h('div');
  let loadId = 0;
  const updateReceipt = () => app.run(async () => {
    const id = selected.value;
    const generation = ++loadId;
    body.replaceChildren();
    if (!id) return;
    const rows = list(await app.read('receipt', id)).filter(l => Number(l.pending) > 0);
    if (generation !== loadId) return;
    const day = input(localDay(), 'date', { max: localDay() });
    const time = input(null, 'time');
    const fields = rows.map(l => ({ ...l, qty: numeric('', { min: 0, max: l.pending, step: l.base_unit === 'pcs' ? 1 : 'any', 'aria-label': 'Primit (' + stockUnitLabel(l.base_unit) + '): ' + l.description }) }));
    const receiptId = crypto.randomUUID();
    body.replaceChildren(table(['Poziție', 'De recepționat', 'Primit acum'], fields.map(l => [
      l.description, l.pending + ' ' + stockUnitLabel(l.base_unit), l.qty,
    ]), 'Factura nu mai are cantități de recepționat.'), rows.length && group(field('Data', day), field('Ora României', time)),
    rows.length && actions(app.button('Preia cantitățile rămase', () => {
      for (const line of fields) line.qty.value = line.pending;
    }), app.button('Înregistrează recepția', async () => {
      if (!day.value || !time.value) throw Error('Completează data și ora recepției.');
      if (fields.some(line => !line.qty.checkValidity())) throw Error('Verifică unitățile și cantitățile primite. Bucățile se introduc ca număr întreg.');
      await app.write('receipt.post', { id: receiptId, invoice: id, at: day.value + 'T' + time.value,
        lines: fields.filter(l => Number(l.qty.value) > 0).map(l => ({ line_id: l.id, quantity: l.qty.value })) });
      await app.refresh();
      app.message('Recepția a fost înregistrată în gestiune.');
    }, true)));
  });
  selected.addEventListener('change', updateReceipt);
  if (selected.value) await updateReceipt();
  return panel('Recepție pe baza unei facturi validate', field('Factură', selected), body);
}
