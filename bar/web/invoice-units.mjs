const pieces = /^(buc|bucata|bucati|st|sticla|sticle|pcs)$/;
const packs = /^(pac|pachet|pachete|bax|baxuri|pack)$/;

export function invoicePieceCount(quantity, unit, description) {
  if (quantity == null || String(quantity).trim() === '') return null;
  const amount = Number(quantity);
  if (!Number.isSafeInteger(amount) || !amount) return null;
  const normalized = String(unit ?? '').trim().toLowerCase().replace(/\.$/, '');
  const name = String(description ?? '');
  if (/\b(?:keg|butoi|garantie|garanție|depozit)\b/i.test(name)) return null;
  if (pieces.test(normalized)) return amount;
  if (!packs.test(normalized)) return null;
  const sizes = [...name.matchAll(/\((\d{1,3}(?:\s*\+\s*\d{1,3})*)\)/g)];
  if (sizes.length !== 1) return null;
  const factor = sizes[0][1].split('+').reduce((sum, part) => sum + Number(part), 0);
  return factor > 1 && Number.isSafeInteger(amount * factor) ? amount * factor : null;
}

export const stockUnitLabel = unit => unit === 'pcs' ? 'buc.' : unit;
