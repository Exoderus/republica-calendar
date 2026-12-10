export const list = value => value ?? [];
export const localDay = (date = new Date()) => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(date);
export const money = value => value == null ? '—' :
  new Intl.NumberFormat('ro-RO', { style: 'currency', currency: 'RON' }).format(value);

export function h(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (value == null || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (value === true) node.setAttribute(key, '');
    else node.setAttribute(key, value);
  }
  node.append(...children.flat(Infinity).filter(x => x != null && x !== false)
    .map(x => x instanceof Node ? x : document.createTextNode(String(x))));
  return node;
}

export const panel = (title, ...children) => h('section', { class: 'panel' }, title && h('h2', {}, title), children);
export const details = (title, ...children) => h('details', {}, h('summary', {}, title), children);
export const group = (...children) => h('div', { class: 'grid' }, children);
export const actions = (...children) => h('div', { class: 'actions' }, children);
export const input = (value, type = 'text', attrs = {}) => {
  const node = h('input', { type, ...attrs });
  if (value != null) node.value = value;
  return node;
};
export const numeric = (value, attrs = {}) => input(value, 'number', { step: 'any', ...attrs });
export const field = (label, node) => h('label', {}, label, node);
export function choice(options, active, placeholder) {
  const node = h('select', {},
    placeholder == null ? null : h('option', { value: '' }, placeholder),
    options.map(([value, name]) => h('option', { value }, name)));
  if (active != null) node.value = active;
  return node;
}
export function table(head, rows, empty = 'Nicio înregistrare.') {
  if (!rows.length) return h('p', {}, empty);
  return h('div', { class: 'table' }, h('table', {},
    h('thead', {}, h('tr', {}, head.map(col => h('th', { scope: 'col' }, col)))),
    h('tbody', {}, rows.map(row => h('tr', {}, row.map(col => h('td', {}, col ?? '—')))))));
}
export function form(fields, label, execute) {
  const submit = h('button', { type: 'submit', class: 'primary' }, label);
  const node = h('form', { onsubmit: async event => {
    event.preventDefault();
    submit.disabled = true;
    try {
      await execute(Object.fromEntries(Object.entries(fields).map(([key, [, el]]) =>
        [key, el.type === 'checkbox' ? el.checked : el.value])));
    } finally { submit.disabled = false; }
  } }, group(Object.values(fields).map(([label, el]) => field(label, el))), actions(submit));
  return node;
}
export async function upload(file) {
  if (!file || file.size === 0 || file.size > 3 * 1024 * 1024) throw Error('Alege un document de până la 3 MiB.');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve(reader.result.split(',')[1]));
    reader.addEventListener('error', () => reject(Error('Fișierul nu a putut fi citit.')));
    reader.readAsDataURL(file);
  });
}
export const materialChoices = items => list(items).filter(i => i.active).map(i => [i.id, i.name + ' · ' + i.base_unit]);
export const check = (checked = false) => h('input', { type: 'checkbox', checked });
export const optional = node => node.value === '' ? null : node.value;
export const status = code => ({
  draft: 'Ciornă', review: 'De verificat', published: 'Publicată', validated: 'Validată', posted: 'Înregistrată',
  approved: 'Aprobat', rejected: 'Respins', confirmed: 'Confirmat', closed: 'Închis', void: 'Anulat',
  opening: 'Deschidere', adjustment: 'Reinventariere', verified: 'Verificat', superseded: 'Înlocuit',
})[code] ?? code;
