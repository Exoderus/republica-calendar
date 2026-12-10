const tidy = text => String(text ?? '').normalize('NFD').replace(/\p{M}/gu, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const totalLabel = /^(total(?:ul)?|sub\s?total|grand total|incasari|numerar|cash|card|tva|discount total|rest|data|raport|de la|pana la|operator|produse cantitate|denumire (?:cantitate|produs)|nr crt)(?:\s|$)/;
const suffixNumber = /^[-+]?\d+(?:[.,]\d+)?$/;
const moneyNumber = /^[-+]?\d+[.,]\d{2}$/;

export function parsePhotoText(text) {
  return String(text).split(/\r?\n/).flatMap(line => {
    const cleaned = line.trim().replace(/\s+(?:ron|lei)\.?$/i, '').trim();
    if (totalLabel.test(tidy(cleaned))) return [];
    const tokens = cleaned.split(/\s+/);
    const values = [];
    while (tokens.length > 1 && suffixNumber.test(tokens.at(-1))) values.unshift(tokens.pop());
    const label = tokens.join(' ').trim();
    if (!/\p{L}{2}/u.test(label) || !values.length) return [];
    const last = values.at(-1);
    // Keep an ambiguous quantity empty so the reviewer must read the source.
    const supportsGross = values.length >= 2 && moneyNumber.test(last);
    const simpleQuantity = values.length === 2 || values.length === 3 && moneyNumber.test(values[1]);
    const quantity = supportsGross && simpleQuantity && !moneyNumber.test(values[0]) ? values[0] :
      values.length === 1 && !moneyNumber.test(last) ? last : '';
    return [{ label, quantity: quantity.replace(',', '.'), gross: supportsGross ? last.replace(',', '.') : '' }];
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
