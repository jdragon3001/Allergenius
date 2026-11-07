import 'server-only';
import { gtinVariants, sameGtin } from './gtin';

export type Lookup = {
  source: 'usda' | 'off';
  name: string;
  brand: string | null;
  gtin: string;
  ingredients: string;
  date: string | null;
  /** Ingredient text is not in English, so keyword tagging can't be trusted. */
  notEnglish?: boolean;
};

type FdcFood = {
  description: string; brandOwner?: string; brandName?: string; gtinUpc?: string; ingredients?: string;
  publishedDate?: string; modifiedDate?: string; dataSource?: string; dataType?: string;
};

// Newest record wins; GDSN (live supplier feed) beats Label Insight (frozen since 2023).
const rank = (f: FdcFood) => [f.publishedDate ?? '', f.modifiedDate ?? '', f.dataSource === 'GDSN' ? 1 : 0] as const;
const newer = (a: FdcFood, b: FdcFood) => {
  const [x, y] = [rank(a), rank(b)];
  return x[0] !== y[0] ? x[0] > y[0] : x[1] !== y[1] ? x[1] > y[1] : x[2] > y[2];
};

class RateLimited extends Error {}

async function fdc(code: string): Promise<Lookup | null> {
  const key = process.env.FDC_API_KEY || 'DEMO_KEY';
  let best: FdcFood | null = null;
  for (const v of gtinVariants(code)) {
    const url = `https://api.nal.usda.gov/fdc/v1/foods/search?dataType=Branded&pageSize=10&query=${v}&api_key=${key}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (res.status === 429) throw new RateLimited();
    if (!res.ok) continue;
    const { foods = [] } = (await res.json()) as { foods?: FdcFood[] };
    for (const f of foods) if (f.gtinUpc && sameGtin(f.gtinUpc, code) && f.ingredients && (!best || newer(f, best))) best = f;
  }
  if (!best) return null;
  return {
    source: 'usda',
    name: best.description,
    brand: best.brandName || best.brandOwner || null,
    gtin: best.gtinUpc!,
    ingredients: best.ingredients!,
    date: best.publishedDate ?? null,
  };
}

async function off(code: string): Promise<Lookup | null> {
  const c = gtinVariants(code).find((v) => v.length === 13) ?? code;
  const res = await fetch(
    `https://world.openfoodfacts.org/api/v2/product/${c}.json?fields=product_name,brands,ingredients_text_en,ingredients_text,last_modified_t`,
    { headers: { 'User-Agent': process.env.OFF_USER_AGENT || 'Allergenius/0.1' }, signal: AbortSignal.timeout(8000) },
  );
  if (!res.ok) return null;
  const { product } = (await res.json()) as { product?: Record<string, string | number> };
  const ingredients = String(product?.ingredients_text_en || product?.ingredients_text || '');
  if (!product || !ingredients) return null;
  return {
    source: 'off',
    name: String(product.product_name || 'Unnamed product'),
    brand: product.brands ? String(product.brands) : null,
    gtin: c,
    ingredients,
    date: product.last_modified_t ? new Date(Number(product.last_modified_t) * 1000).toISOString().slice(0, 10) : null,
    notEnglish: !product.ingredients_text_en,
  };
}

/** USDA first, then Open Food Facts. Either way a person confirms the text before it counts. */
export async function lookupBarcode(code: string): Promise<Lookup | null> {
  if (!gtinVariants(code).length) return null;
  let limited = false;
  const usda = await fdc(code).catch((e) => {
    if (e instanceof RateLimited) { limited = true; return null; }
    throw e;
  });
  const hit = usda ?? (await off(code));
  if (!hit && limited) throw new Error('USDA lookup limit reached for this hour and Open Food Facts has no match. Use the label instead.');
  return hit;
}
