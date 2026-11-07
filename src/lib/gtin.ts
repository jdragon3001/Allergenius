// FoodData Central matches barcodes as exact strings and stores them as 11–14 digits,
// so a lookup tries every zero-padded form of the same number.

export const digits = (s: string) => s.replace(/\D/g, '');
const unpad = (s: string) => digits(s).replace(/^0+/, '');

export function gtinVariants(code: string): string[] {
  const base = unpad(code);
  if (base.length < 6 || base.length > 14) return [];
  const out = new Set([base]);
  for (const len of [12, 13, 14]) if (len >= base.length) out.add(base.padStart(len, '0'));
  return [...out];
}

export const sameGtin = (a: string, b: string) => unpad(a) !== '' && unpad(a) === unpad(b);
export const gtin14 = (code: string) => unpad(code).padStart(14, '0');
