const tidy = text => String(text ?? '').normalize('NFD').replace(/\p{M}/gu, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const totalLabel = /^(total(?:ul)?|sub\s?total|grand total|incasari|numerar|cash|card|tva|discount total|rest|data|raport|de la|pana la|operator|produse cantitate|denumire (?:cantitate|produs)|nr crt)(?:\s|$)/;
const suffixNumber = /^[-+]?\d+(?:[.,]\d+)?$/;
const moneyNumber = /^[-+]?\d+[.,]\d{2}$/;

const metadataLabel = /^(nr reg com|registrul comertului|cif|cui|telefon|sediul|cod fiscal|semnatura|exemplar|mijlocul de transport|date privind expeditia|acest document|greutate|pag|banca|contul)(?:\s|$)/;

export function looksLikeInvoice(text) {
  const clean = tidy(text);
  const due = /\b(?:data )?scadenta\b/.test(clean);
  const buyer = /\b(?:cumparator|beneficiar)\b/.test(clean);
  const supplier = /\b(?:furnizor|fufnizor)\b/.test(clean);
  return (due && (buyer || supplier)) ||
    (/\b(?:factura|factura fiscala)\b/.test(clean) && (buyer || supplier || /\btotal de plata\b/.test(clean)));
}

export const hasInvoiceFilename = name => /\bfactur(?:a|e|i)?\b/.test(tidy(name));

export function parsePhotoText(text) {
  if (looksLikeInvoice(text)) return [];
  return String(text).split(/\r?\n/).flatMap(line => {
    const cleaned = line.trim().replace(/\s+(?:ron|lei)\.?$/i, '').trim();
    const clean = tidy(cleaned);
    if (totalLabel.test(clean) || metadataLabel.test(clean)) return [];
    const tokens = cleaned.split(/\s+/);
    const values = [];
    while (tokens.length > 1 && suffixNumber.test(tokens.at(-1))) values.unshift(tokens.pop());
    const label = tokens.join(' ').trim();
    if (!/\p{L}{2}/u.test(label) || !values.length) return [];
    const last = values.at(-1);
    // Additional numeric columns can include a unit price, VAT, or part of the name.
    if (values.length !== 2 || !moneyNumber.test(last)) return [];
    const quantity = values[0].replace(',', '.');
    return [{ label, quantity, gross: last.replace(',', '.') }];
  });
}

function edits(left, right) {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 0; i < left.length; i++) {
    const next = [i + 1];
    for (let j = 0; j < right.length; j++) {
      next.push(Math.min(next[j] + 1, previous[j + 1] + 1, previous[j] + Number(left[i] !== right[j])));
    }
    previous = next;
  }
  return previous.at(-1);
}

export function matchPhotoProduct(label, products) {
  const clean = tidy(label);
  if (!clean) return null;
  const exact = products.filter(p => tidy(p.sku) === clean || tidy(p.name) === clean);
  if (exact.length === 1) return exact[0];
  if (exact.length || clean.length < 6) return null;
  const digits = text => (text.match(/\d+/g) ?? []).join('|');
  const limit = clean.length < 10 ? 1 : 2;
  const candidates = products.flatMap(product => {
    const name = tidy(product.name);
    if (digits(name) !== digits(clean) || Math.abs(name.length - clean.length) > limit) return [];
    const distance = edits(clean, name);
    return distance <= limit ? [{ product, distance }] : [];
  }).sort((a, b) => a.distance - b.distance);
  if (!candidates.length || candidates[0].distance === candidates[1]?.distance) return null;
  return candidates[0].product;
}
