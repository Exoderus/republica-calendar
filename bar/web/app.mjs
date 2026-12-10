import { createClient } from '@supabase/supabase-js';
import { h, panel } from './ui.mjs';
import { catalog, recipe, specification, inventory, receiving } from './stock.mjs';
import { sales, salesReport } from './pos.mjs';
import { invoices, invoice, evidence } from './purchases.mjs';
import { finance } from './finance.mjs';
import { forecast } from './forecast.mjs';

const client = createClient(BAR_URL, BAR_KEY, { auth: { flowType: 'pkce' } });
const content = document.querySelector('#content');
const nav = document.querySelector('#navigation');
const account = document.querySelector('#account');
const heading = document.querySelector('h1');
const notice = document.querySelector('#notice');
const routes = {
  home: ['Panou', forecast],
  catalog: ['Nomenclator', catalog], recipe: ['Rețetă', recipe], spec: ['Rețetar V3', specification],
  stock: ['Stoc și inventar', inventory], receipts: ['Recepții', receiving], sales: ['Import POS', sales, true],
  report: ['Revizie raport POS', salesReport, true], invoices: ['Facturi', invoices, true],
  invoice: ['Factură', invoice, true], evidence: ['Referință de cost', evidence, true],
  finance: ['Financiar', finance, true],
};
let member;
let invoiceFile;
let renderId = 0;
const financeAccess = () => ['admin', 'finance'].includes(member?.role);

function message(text, isError = false) {
  notice.textContent = text;
  notice.hidden = !text;
  notice.classList.toggle('error', isError);
}
async function rpc(name, payload) {
  const { data, error } = await client.rpc(name, payload);
  if (error) {
    const safe = !error.code || /^[0-9A-Z]{5}$/.test(error.code);
    const display = error.code === 'P0001' || error.code === '42501' ? error.message :
      error.code === '23505' ? 'Înregistrarea există deja sau valorile se repetă.' :
        safe ? 'Datele nu au putut fi procesate. Verifică valorile și încearcă din nou.' : 'Conexiunea cu Bar nu este disponibilă.';
    throw Error(display);
  }
  return data;
}
const read = (view, id = null, date = null) => rpc('bar_read', { p_view: view, p_id: id, p_date: date });
const write = (action, data) => rpc('bar_write', { p_action: action, p: data });
const run = async action => {
  message('');
  try { return await action(); } catch (error) { message(error.message, true); return undefined; }
};
const button = (label, action, primary = false) => h('button', {
  type: 'button', class: primary ? 'primary' : '',
  onclick: async event => {
    const element = event.currentTarget;
    element.disabled = true;
    try { await run(action); } finally { element.disabled = false; }
  },
}, label);
function go(route, id = '') {
  const hash = '#' + route + (id ? '/' + id : '');
  if (location.hash === hash) return render();
  location.hash = hash;
}
function openInvoiceFile(file) {
  invoiceFile = file;
  return go('invoices');
}
const signOut = async () => {
  const { error } = await client.auth.signOut({ scope: 'local' });
  if (error) throw Error('Închiderea sesiunii a eșuat.');
  member = null;
  invoiceFile = undefined;
  renderId++;
  history.replaceState(null, '', location.pathname);
  signedOut();
};
function signedOut(reason) {
  heading.textContent = 'Republica | Bar';
  document.title = 'Republica | Bar';
  nav.hidden = true;
  account.hidden = true;
  content.replaceChildren(panel(reason ? 'Acces Bar' : 'Autentificare', h('div', { class: 'entry' },
    h('p', {}, reason ?? 'Intră cu contul Google autorizat pentru Republica | Bar.'),
    button(reason ? 'Folosește alt cont' : 'Continuă cu Google', async () => {
      if (reason) await signOut();
      const response = await fetch(BAR_URL + '/auth/v1/settings', { headers: { apikey: BAR_KEY } });
      if (!response.ok) throw Error('Serviciul de autentificare nu răspunde.');
      const settings = await response.json();
      if (!settings.external?.google) throw Error('Autentificarea Google nu este încă activată pentru Bar.');
      const { error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } },
      });
      if (error) throw Error('Autentificarea Google nu este disponibilă momentan.');
    }, true))));
}
async function interpret(file, mediaType) {
  const { data, error } = await client.functions.invoke('bar-invoice-ai', { body: { file, media_type: mediaType } });
  if (error || !data?.invoice) {
    let detail = data;
    if (error?.context instanceof Response) {
      detail = await error.context.json().catch(() => null);
    }
    throw Error(detail?.error ?? 'Interpretarea AI este indisponibilă. Poți continua cu introducerea manuală.');
  }
  return data.invoice;
}
const app = { read, write, run, button, go, message, refresh: () => render(), interpret, financeAccess, openInvoiceFile };
async function render() {
  if (!member) return;
  const stamp = ++renderId;
  const [route, id] = location.hash.slice(1).split('/');
  const active = routes[route] && (!routes[route][2] || financeAccess()) ? route : 'home';
  const [title, view] = routes[active];
  heading.textContent = title;
  document.title = title + ' · Republica | Bar';
  nav.hidden = false;
  account.hidden = false;
  account.replaceChildren(h('span', {}, member.name), button('Ieșire', signOut));
  const links = ['home', 'finance', 'catalog', 'stock', 'receipts', 'invoices', 'sales'];
  nav.replaceChildren(...links.filter(key => !routes[key][2] || financeAccess()).map(key => {
    const link = button(routes[key][0], () => go(key));
    if (key === active) link.setAttribute('aria-current', 'page');
    return link;
  }));
  content.replaceChildren(h('p', {}, 'Se încarcă…'));
  try {
    const body = await view(app, id, active === 'invoices' ? invoiceFile : undefined);
    if (stamp === renderId) {
      if (active === 'invoices') invoiceFile = undefined;
      content.replaceChildren(body);
    }
  } catch (error) {
    if (stamp === renderId) content.replaceChildren(panel('Secțiune indisponibilă', h('p', {}, error.message),
      button('Reîncearcă', render)));
  }
}
async function boot() {
  const { data } = await client.auth.getSession();
  if (!data.session) return signedOut();
  try {
    member = await read('session');
    await render();
  } catch (error) { signedOut(error.message); }
}
window.addEventListener('hashchange', () => { message(''); void render(); });
client.auth.onAuthStateChange(event => {
  if (event === 'SIGNED_OUT' && member) {
    member = null;
    invoiceFile = undefined;
    renderId++;
    signedOut();
  }
});
void boot();
