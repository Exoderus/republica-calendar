import { actions, details, field, group, h, list, numeric, optional, panel, table } from './ui.mjs';

const amount = (quantity, unit) => quantity == null ? '—' :
  new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 2 }).format(quantity) + ' ' + unit;
const days = value => value == null ? '—' : value > 3649 ? 'Peste 10 ani' : value + ' zile';

function placeOrder(asOf, period) {
  if (period == null) return '—';
  if (period === 0) return h('strong', { class: 'order-now' }, 'Astăzi');
  if (period > 3649) return 'Peste 10 ani';
  const date = new Date(asOf + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + period);
  return new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date);
}

export async function forecast(app) {
  const projection = await app.read('forecast');
  const items = list(projection.items);
  const numberToOrder = items.filter(item => item.order_in_days === 0).length;
  const numberNotCounted = items.filter(item => item.quantity == null).length;
  const notices = actions(
    projection.inactive_materials > 0 && app.button('Verifică nomenclatorul', () => app.go('catalog')),
    app.button('Stoc și inventar', () => app.go('stock')),
    app.financeAccess() && app.button('Încarcă raport POS', () => app.go('sales')));
  const settings = items.map(item => {
    const lead = numeric(item.purchase_lead_days, { min: 0, max: 365, step: 1 });
    const cover = numeric(item.purchase_cover_days, { min: 1, max: 365, step: 1 });
    return details(item.name, group(field('Termen de livrare (zile)', lead), field('Acoperire dorită după livrare (zile)', cover)),
      actions(app.button('Salvează', async () => {
        if (optional(lead) != null && !lead.checkValidity() || optional(cover) != null && !cover.checkValidity()) {
          throw Error('Introdu un număr întreg de zile în intervalul afișat.');
        }
        await app.write('forecast.settings', { id: item.id, lead: lead.value, cover: cover.value });
        await app.refresh();
        app.message('Termenele de aprovizionare au fost salvate.');
      })));
  });
  const metric = (label, value) => h('div', { class: 'metric' }, label, h('strong', {}, value));
  return h('div', {}, panel('Forecast aprovizionare',
    h('p', {}, 'Estimări pe baza stocului inventariat și a consumului din rapoartele POS înregistrate în ultimele 30 de zile.'),
    group(metric('De comandat astăzi', numberToOrder), metric('Zile POS cu consum înregistrat', projection.covered_days),
      metric('Materii prime active fără inventar', numberNotCounted)),
    !items.length && h('p', {}, 'Activează materiile prime verificate din nomenclator, apoi înregistrează inventarul de deschidere.'),
    notices,
    table(['Materie primă', 'Stoc', 'Consum mediu / zi', 'Până la epuizare', 'Comandă până la', 'Cantitate estimată'],
      items.map(item => [
        item.name, item.quantity == null ? 'Neinventariat' : amount(item.quantity, item.base_unit),
        item.daily_rate == null ? item.observed_days + '/3 zile înregistrate' : amount(item.daily_rate, item.base_unit),
        days(item.days_to_empty), placeOrder(projection.as_of, item.order_in_days),
        amount(item.order_quantity, item.base_unit),
      ]), 'Nu există materii prime active.'),
    items.length > 0 && h('p', {}, 'Estimarea folosește minimum trei zile POS înregistrate. Cantitatea propusă acoperă termenul de livrare, perioada dorită după livrare și pragul de rezervă.')),
    app.financeAccess() && items.length > 0 && panel('Termene de aprovizionare', settings));
}
