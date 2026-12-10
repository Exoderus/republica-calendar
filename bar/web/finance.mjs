import { actions, check, choice, details, field, form, group, h, input, list, localDay, money, numeric, panel, status, table } from './ui.mjs';

export async function finance(app) {
  const selector = input(localDay().slice(0, 7), 'month');
  const body = h('div');
  let generation = 0;
  async function load() {
    const month = selector.value + '-01';
    if (!selector.value) throw Error('Alege luna pentru raport.');
    const current = ++generation;
    const data = await app.read('finance', null, month);
    if (current === generation) body.replaceChildren(monthPanel(app, data, month, load));
  }
  selector.addEventListener('change', () => app.run(load));
  await load();
  return h('div', {}, panel('Perioadă', field('Luna raportului', selector)), body);
}

function monthPanel(app, data, month, refresh) {
  const s = data.summary;
  const setup = data.setup;
  const reserve = data.reserve;
  const categories = list(data.categories).map(row => [row.id, row.name]);
  const budgets = list(data.budgets);
  const expenses = list(data.expenses);
  const name = id => categories.find(([key]) => key === id)?.[1] ?? '—';
  const save = (action, message) => async values => app.run(async () => {
    await app.write(action, { ...values, month });
    await refresh();
    app.message(message);
  });
  const bool = value => value == null ? '—' : value ? 'Da' : 'Nu';
  const metric = (title, value) => h('div', { class: 'metric' }, title, h('strong', {}, value ?? '—'));
  const margin = s?.reported_net_ron > 0 && s.reported_cogs_ron != null ?
    100 * (s.reported_net_ron - s.reported_cogs_ron) / s.reported_net_ron : null;
  const noPlan = h('p', {}, 'Configurează ipotezele și bugetul lunii. Vânzările apar după aprobarea rapoartelor POS.');
  return h('div', {},
    panel('Rezultat managerial', s ? group(
      metric('Vânzări brute raportate', money(s.reported_gross_ron)), metric('Vânzări fără TVA', money(s.reported_net_ron)),
      metric('Cost marfă', money(s.reported_cogs_ron)), metric('Marjă brută pe zile acoperite', margin == null ? null : margin.toLocaleString('ro-RO', { maximumFractionDigits: 2 }) + '%'),
      metric('Costuri necomerciale', money(s.noncommercial_cost_ron)), metric('Costuri variabile înregistrate', money(s.booked_variable_cost_ron)),
      metric('Contribuție raportată', money(s.reported_contribution_ron)), metric('Rezultat net estimat', money(s.estimated_net_result_to_date_ron))) : noPlan,
      s && h('p', {}, s.covered_days + ' din ' + s.elapsed_days + ' zile acoperite · ' + s.unknown_vat_days + ' cu TVA incomplet · '
        + s.unknown_cogs_days + ' cu cost necalculat · ' + s.unreviewed_expense_days + ' cu cheltuieli nerevizuite')),
    panel('Prag de rentabilitate', group(
      metric('Țintă brută lunară', money(s?.monthly_break_even_gross_ron)),
      metric('Țintă pe zi lucrată', money(s?.planned_daily_open_target_ron)),
      metric('Echivalent pe 7 zile calendaristice', money(s?.weekly_calendar_equivalent_ron)),
      metric('Costuri fixe prognozate', money(s?.forecast_fixed_cost)),
      metric('Vânzări brute rămase până la prag', money(s?.remaining_sales_gross_ron)),
      metric('Țintă zilnică recalculată', money(s?.revised_daily_target_ron)),
      metric('Prag atins', bool(s?.break_even_reached)))),
    panel('Rezervă de numerar',
      group(metric('Sold disponibil', money(reserve?.available_ron)), metric('Rezervă țintă', money(reserve?.target_ron)),
        metric('Diferență de acoperit', reserve ? money(Math.max(0, reserve.target_ron - reserve.available_ron)) : '—')),
      reserve && h('p', {}, reserve.measured_day + ' · ' + reserve.source_note),
      setup && details('Actualizează rezerva', form({
        day: ['Data măsurării', input(reserve?.measured_day, 'date', { required: true })],
        available: ['Sold disponibil (lei)', numeric(reserve?.available_ron, { required: true, min: 0 })],
        target: ['Rezervă țintă (lei)', numeric(reserve?.target_ron, { required: true, min: 0 })],
        note: ['Sursa soldului', input(reserve?.source_note, 'text', { required: true })],
      }, 'Salvează rezerva', save('finance.reserve', 'Rezerva a fost actualizată.')))),
    details('Rezultat pe zile', table(['Zi','POS aprobat','Brut','Net','Cost marfă','Cost necomercial','Contribuție'],
      list(data.days).map(day => [day.business_day,bool(day.sales_covered),money(day.commercial_gross_ron),money(day.commercial_net_ron),
        money(day.cogs_ron),money(day.noncommercial_cost_ron),money(day.reported_contribution_ron)]))),
    details('Ipoteze și aprobare lunară', h('p', {}, 'Stare: ' + (status(setup?.status) ?? 'Neconfigurată')),
      (!setup || setup.status === 'draft') && form({
        open_days: ['Zile planificate deschis', numeric(setup?.planned_open_days, { min: 1, max: 31, required: true })],
        ratio: ['Raport estimat net / brut (între 0 și 1)', numeric(setup?.expected_net_to_gross_ratio, { max: 1, required: true })],
        cogs: ['Cost marfă (% din net)', numeric(setup?.expected_cogs_pct_net, { min: 0, required: true })],
        variable: ['Costuri variabile (% din net)', numeric(setup?.expected_variable_pct_net, { min: 0, required: true })],
        noncommercial: ['Consum necomercial (% din net)', numeric(setup?.expected_noncommercial_pct_net, { min: 0, required: true })],
        tax_regime: ['Regim fiscal confirmat', choice([['unconfirmed','În așteptare'], ['turnover','Cifră de afaceri'],
          ['profit','Profit'], ['none','Fără impozit']], setup?.tax_regime ?? 'unconfirmed')],
        tax_rate: ['Cotă de impozit (%)', numeric(setup?.tax_rate_pct, { min: 0, max: 100 })],
        tax_note: ['Baza înregistrării regimului', input(setup?.tax_note)],
      }, 'Salvează ipotezele', save('finance.setup', 'Ipotezele lunii au fost salvate.')),
      setup?.status === 'draft' && actions(app.button('Aprobă configurația lunii', () => save('finance.approve', 'Configurația lunii a fost aprobată.')({}), true)),
      setup && setup.status !== 'closed' && form({
        through: ['Cheltuieli verificate până la data inclusiv', input(setup.expense_review_through, 'date', { required: true })],
      }, 'Confirmă revizia cheltuielilor', save('finance.review', 'Data reviziei a fost actualizată.'))),
    details('Buget și cheltuieli', table(['Categorie','Linie buget','Plan'], budgets.map(b => [name(b.category_id),b.label,money(b.planned_cost_ron)])),
      setup?.status === 'draft' && details('Adaugă sau actualizează o linie de buget', form({
        category: ['Categorie', choice(categories, null, 'Alege')],
        label: ['Linie de buget', input(null, 'text', { required: true })],
        cost: ['Cost planificat (lei)', numeric(null, { min: 0, required: true })],
        basis: ['Bază', choice([['estimate','Estimare'],['contract','Contract'],['prior_actual','Cost anterior'],['other','Altă bază']], 'estimate')],
        note: ['Justificare', input(null, 'text', { required: true })], finalized: ['Finalizează linia pe costul efectiv', check()],
      }, 'Salvează linia', save('budget.save', 'Bugetul a fost actualizat.'))),
      table(['Data','Categorie','Cheltuială','Alocat','Stare'], expenses.map(e => [
        e.incurred_date,name(e.category_id),e.label,money(e.cost_ron),
        e.status === 'draft' ? app.button('Confirmă', () => save('expense.confirm', 'Cheltuiala a fost confirmată.')({ id: e.id })) : status(e.status),
      ])),
      details('Adaugă cheltuială', form({
        day: ['Dată cheltuială', input(null, 'date', { required: true })],
        category: ['Categorie', choice(categories, null, 'Alege')],
        budget: ['Linie buget asociată', choice(budgets.map(b => [b.id,b.label]), null, 'Fără linie asociată')],
        label: ['Denumire', input(null, 'text', { required: true })],
        net: ['Net (lei)', numeric(null, { required: true })],
        tax: ['TVA (lei)', numeric(null, { required: true })],
        recoverable_tax: ['TVA deductibil (lei)', numeric(null, { required: true })],
        allocation: ['Pondere alocată Barului (%)', numeric(null, { required: true, min: 0, max: 100 })],
        note: ['Baza alocării', input(null, 'text', { required: true })],
        reference: ['Referință unică document sau evidență', input(null, 'text', { required: true })],
      }, 'Salvează cheltuiala', save('expense.save', 'Cheltuiala a fost salvată pentru confirmare.')))));
}
