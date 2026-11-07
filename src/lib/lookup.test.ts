import { afterEach, describe, expect, it, vi } from 'vitest';
import { lookupBarcode } from './lookup';

// Canned upstream responses: USDA stores the same product under several barcode paddings and versions.
const usda = (foods: object[]) => new Response(JSON.stringify({ foods }));
const usdaDupes = [
  { description: 'MAYO (old)', gtinUpc: '48001353565', ingredients: 'OLD RECIPE', publishedDate: '2021-03-01', dataSource: 'LI' },
  { description: 'MAYO', brandOwner: 'Unilever', gtinUpc: '00048001353565', ingredients: 'SOYBEAN OIL, WATER, WHOLE EGGS', publishedDate: '2025-06-01', dataSource: 'GDSN' },
  { description: 'Some other product', gtinUpc: '048001353566', ingredients: 'X', publishedDate: '2026-01-01' },
];

afterEach(() => vi.unstubAllGlobals());

describe('barcode lookup', () => {
  it('takes the newest USDA record for the scanned barcode, whatever padding it was stored with', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => usda(usdaDupes)));
    const hit = await lookupBarcode('048001353565');
    expect(hit).toMatchObject({ source: 'usda', ingredients: 'SOYBEAN OIL, WATER, WHOLE EGGS', brand: 'Unilever', date: '2025-06-01' });
  });

  it('falls back to Open Food Facts when USDA has no record', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => url.includes('nal.usda.gov')
      ? usda([])
      : new Response(JSON.stringify({ product: { product_name: 'Sauce', ingredients_text_en: 'water, mustard seed' } }))));
    expect(await lookupBarcode('0123456789012')).toMatchObject({ source: 'off', ingredients: 'water, mustard seed' });
  });

  it('falls back to Open Food Facts when the USDA hourly limit is hit, and says so if that misses too', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => url.includes('nal.usda.gov')
      ? new Response('', { status: 429 })
      : new Response(JSON.stringify({ status: 0 }))));
    await expect(lookupBarcode('048001353565')).rejects.toThrow(/limit reached/);
  });

  it('rejects input that is not a barcode without calling anything', async () => {
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    expect(await lookupBarcode('abc')).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });
});
