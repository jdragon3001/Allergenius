import { describe, expect, it } from 'vitest';
import { dishStatus, dueForRecheck, indexSnapshot, type Snapshot } from './status';
import { presetAllergens, suggestAllergens } from './allergens';
import { gtinVariants, sameGtin } from './gtin';

const T0 = '2026-10-01T12:00:00Z';
const T1 = '2026-10-02T12:00:00Z';
const NOW = Date.parse('2026-10-05T12:00:00Z');
const EXP = '2026-12-31T12:00:00Z'; // T1 + 90 days

// Mustard (m) and egg (e). Aioli = mayo (egg + mustard) used in a burger (fixed) and fries (removable dip).
// The plain potato goes in the fryer, which also handles egg (listed by hand: say, a tempura special).
function menu(): Snapshot {
  return {
    generatedAt: T1,
    restaurant: { id: 'r', name: 'R', slug: 'r', recheckDays: 90 },
    allergens: [{ id: 'm', name: 'Mustard', createdAt: T0 }, { id: 'e', name: 'Egg', createdAt: T0 }],
    stations: [{ id: 'fryer', name: 'Fryer', allergenIds: ['e'] }],
    items: [
      { id: 'mayo', name: 'Mayo', factsChangedAt: T0, allergens: [{ allergenId: 'e', kind: 'contains' }, { allergenId: 'm', kind: 'contains' }] },
      { id: 'potato', name: 'Potato', factsChangedAt: T0, allergens: [] },
      { id: 'bun', name: 'Bun', factsChangedAt: T0, allergens: [] },
    ],
    components: [{ id: 'aioli', name: 'House aioli', factsChangedAt: T0, parts: [{ itemId: 'mayo', componentId: null }] }],
    dishes: [
      { id: 'burger', name: 'Burger', section: 'Mains', description: null, price: null, active: true, factsChangedAt: T0,
        parts: [{ itemId: 'bun', componentId: null, removable: false, removalNote: null },
                { itemId: null, componentId: 'aioli', removable: false, removalNote: null }],
        stationsAnswered: true, stations: [] },
      { id: 'fries', name: 'Fries', section: 'Sides', description: null, price: null, active: true, factsChangedAt: T0,
        parts: [{ itemId: 'potato', componentId: null, removable: false, removalNote: null },
                { itemId: null, componentId: 'aioli', removable: true, removalNote: 'Order without the aioli dip' }],
        stationsAnswered: true, stations: [] },
      { id: 'plain', name: 'Plain potato', section: 'Sides', description: null, price: null, active: true, factsChangedAt: T0,
        parts: [{ itemId: 'potato', componentId: null, removable: false, removalNote: null }],
        stationsAnswered: true, stations: [{ stationId: 'fryer', separate: false }] },
    ],
    signoffs: ['mayo', 'potato', 'bun', 'aioli', 'burger', 'fries', 'plain'].map((targetId) => ({ targetId, signerName: 'Chef Mike', signedAt: T1, expiresAt: EXP })),
  };
}
const status = (s: Snapshot, dishId: string, allergens: string[], now = NOW) =>
  dishStatus(indexSnapshot(s), s.dishes.find((d) => d.id === dishId)!, allergens, now);

describe('dish state', () => {
  it('red when a fixed part contains the allergen', () => {
    expect(status(menu(), 'burger', ['m'])).toMatchObject({ state: 'red', because: ['Mustard'] });
  });

  it('yellow with the removal instruction when only a removable part contains it', () => {
    expect(status(menu(), 'fries', ['m'])).toMatchObject({ state: 'yellow', removals: ['Order without the aioli dip'] });
  });

  it('safe, carrying the attester, when nothing contains it and cross-contact is clean', () => {
    expect(status(menu(), 'plain', ['m'])).toMatchObject({ state: 'safe', attestedBy: 'Chef Mike', attestedAt: T1 });
  });

  it('never safe when a station it uses handles the allergen, or its stations are not answered', () => {
    expect(status(menu(), 'plain', ['e'])).toMatchObject({ state: 'shared', sharedAt: ['Fryer'] });
    const s = menu();
    s.dishes[2].stationsAnswered = false;
    expect(status(s, 'plain', ['m']).state).toBe('shared');
  });

  it('another menu dish cooked at the same station brings its allergens there', () => {
    const s = menu();
    s.dishes[1].stations = [{ stationId: 'fryer', separate: false }]; // fries (aioli: mustard) now fried too
    expect(status(s, 'plain', ['m'])).toMatchObject({ state: 'shared', sharedAt: ['Fryer'] });
  });

  it("a dish's own ingredients do not make its station shared for itself", () => {
    const s = menu();
    s.stations[0].allergenIds = [];
    s.dishes[1].stations = [{ stationId: 'fryer', separate: false }];
    expect(status(s, 'fries', ['m'])).toMatchObject({ state: 'yellow', sharedKitchen: undefined });
  });

  it('drafts are not cooked yet, so they expose nothing', () => {
    const s = menu();
    s.dishes[1].stations = [{ stationId: 'fryer', separate: false }];
    s.dishes[1].active = false;
    expect(status(s, 'plain', ['m']).state).toBe('safe');
  });

  it('a dish that can be cooked separately tells the guest to ask for that', () => {
    const s = menu();
    s.dishes[2].stations = [{ stationId: 'fryer', separate: true }];
    expect(status(s, 'plain', ['e'])).toMatchObject({ state: 'yellow', removals: ['Ask for it cooked separately from the shared fryer'] });
  });

  it('a "may contain" item blocks safe', () => {
    const s = menu();
    s.items[0].allergens = [{ allergenId: 'm', kind: 'may_contain' }];
    expect(status(s, 'burger', ['m']).state).toBe('shared');
  });

  it('worst state across selected allergens wins', () => {
    expect(status(menu(), 'plain', ['m', 'e']).state).toBe('shared');
    expect(status(menu(), 'burger', ['m', 'e'])).toMatchObject({ state: 'red', because: ['Mustard', 'Egg'] });
  });

  it('raising the recheck window later does not revive a lapsed sign-off', () => {
    const s = menu();
    s.restaurant.recheckDays = 730;
    expect(status(s, 'plain', ['m'], Date.parse(T1) + 91 * 86_400_000).state).toBe('unverified');
  });

  it('lowering the recheck window takes effect immediately', () => {
    const s = menu();
    s.restaurant.recheckDays = 2;
    expect(status(s, 'plain', ['m']).state).toBe('unverified');
  });

  it('expires after the recheck window', () => {
    const later = Date.parse(T1) + 91 * 86_400_000;
    expect(status(menu(), 'plain', ['m'], later).state).toBe('unverified');
  });
});

describe('sign-off lives where the fact lives', () => {
  it('editing a component makes its dishes unverified; one component sign-off restores them, with no dish re-sign', () => {
    const s = menu();
    s.items.push({ id: 'oil', name: 'Oil', factsChangedAt: T0, allergens: [] });
    s.signoffs.push({ targetId: 'oil', signerName: 'Chef Mike', signedAt: T1, expiresAt: EXP });
    s.components[0].parts = [{ itemId: 'oil', componentId: null }]; // aioli reformulated without mayo
    s.components[0].factsChangedAt = '2026-10-03T12:00:00Z';
    expect(status(s, 'fries', ['m']).state).toBe('unverified');

    s.signoffs = s.signoffs.map((x) => (x.targetId === 'aioli' ? { ...x, signedAt: '2026-10-04T12:00:00Z' } : x));
    expect(status(s, 'fries', ['m']).state).toBe('safe'); // dish sign-off from T1 still stands
  });

  it('a new allergen in a component turns its dishes red immediately, even before sign-off', () => {
    const s = menu();
    s.items[2].allergens = [{ allergenId: 'm', kind: 'contains' }]; // bun now has mustard
    s.items[2].factsChangedAt = '2026-10-03T12:00:00Z';
    expect(status(s, 'burger', ['m']).state).toBe('red');
  });

  it('an allergen added after sign-off is not vouched for until everything is re-confirmed', () => {
    const s = menu();
    s.allergens.push({ id: 'c', name: 'Celery', createdAt: '2026-10-03T12:00:00Z' });
    expect(status(s, 'plain', ['c']).state).toBe('unverified');
    expect(dueForRecheck(s, NOW).every((d) => d.reason === 'allergen')).toBe(true);
  });

  it('lists what is due and why', () => {
    const s = menu();
    s.signoffs = s.signoffs.filter((x) => x.targetId !== 'bun');
    s.components[0].factsChangedAt = '2026-10-03T12:00:00Z';
    const due = dueForRecheck(s, NOW).map((d) => `${d.id}:${d.reason}`);
    expect(due).toEqual(['bun:never', 'aioli:changed']);
    expect(dueForRecheck(menu(), Date.parse(T1) + 91 * 86_400_000)).toHaveLength(7);
  });
});

describe('allergen suggestions', () => {
  const allergens = presetAllergens('us9', ['Mustard']).map((a) => ({ ...a, id: a.name }));
  const tag = (text: string) => suggestAllergens(text, allergens);

  it('tags hidden sources by synonym', () => {
    const { suggestions } = tag('Water, whey powder, semolina, tahini, distilled vinegar, mustard seed');
    expect(suggestions.map((s) => s.allergenId).sort()).toEqual(['Milk', 'Mustard', 'Sesame', 'Wheat']);
  });

  it('separates "may contain" from contains', () => {
    const { suggestions } = tag('Sugar, cocoa. May contain peanuts and tree nuts such as almonds.');
    expect(suggestions.map(({ allergenId, kind }) => ({ allergenId, kind }))).toEqual([
      { allergenId: 'Tree nuts', kind: 'may_contain' },
      { allergenId: 'Peanuts', kind: 'may_contain' },
    ]);
  });

  it('does not mistake cocoa butter or cream of tartar for milk, or buckwheat for wheat', () => {
    expect(tag('Cocoa butter, cream of tartar, buckwheat').suggestions).toEqual([]);
  });

  it('notes the refined soybean oil exemption instead of tagging soy', () => {
    const r = tag('Soybean oil, egg yolks, vinegar, salt');
    expect(r.suggestions.map((s) => s.allergenId)).toEqual(['Egg']);
    expect(r.notes[0]).toMatch(/Soybean oil/);
  });

  it('a "may contain" clause in the middle of a list does not downgrade what follows it', () => {
    const r = tag('sugar, wheat flour, may contain peanuts, milk powder, salt');
    expect(r.suggestions.find((s) => s.allergenId === 'Milk')?.kind).toBe('contains');
    expect(r.suggestions.find((s) => s.allergenId === 'Peanuts')?.kind).toBe('contains');
  });

  it('a "may contain" sentence on its own line is precautionary', () => {
    const r = tag('Ingredients: sugar, cocoa\nMay contain milk');
    expect(r.suggestions).toEqual([{ allergenId: 'Milk', kind: 'may_contain', terms: ['milk'] }]);
  });

  it('catches common names that do not spell out the allergen', () => {
    const got = (t: string) => tag(t).suggestions.map((s) => s.allergenId);
    expect(got('roasted mixed nuts')).toEqual(['Tree nuts']);
    expect(got('tree-nut oil')).toEqual(['Tree nuts']);
    expect(got('shellfish extract')).toEqual(['Crustacean shellfish']);
    expect(got('sea bass, caviar')).toEqual(['Fish']);
    expect(got('gouda, brie, dulce de leche')).toEqual(['Milk']);
    expect(got('egg yolk')).toEqual(['Egg']);
    expect(got('vital gluten')).toEqual(['Wheat']);
  });

  it('says so when label text matches nothing, e.g. a non-English label', () => {
    const r = tag('farine de blé, lait, oeufs');
    expect(r.suggestions).toEqual([]);
    expect(r.notes.join(' ')).toMatch(/No allergens matched/);
  });

  it('flags vague terms for a human to check', () => {
    expect(tag('Salt, spices, natural flavors').flags).toEqual(['natural flavor', 'spice']);
  });

  it('mustard as a custom allergen catches it hidden in mayo-style dressings', () => {
    const { suggestions } = tag('Soybean oil, water, egg yolk, vinegar, salt, mustard flour, lemon juice');
    expect(suggestions.map((s) => s.allergenId)).toEqual(['Egg', 'Mustard']);
  });
});

describe('barcodes', () => {
  it('produces every zero-padded form FDC might store', () => {
    expect(gtinVariants('048001353565')).toEqual(['48001353565', '048001353565', '0048001353565', '00048001353565']);
    expect(gtinVariants('12')).toEqual([]);
  });
  it('compares ignoring padding', () => {
    expect(sameGtin('00048001353565', '048001353565')).toBe(true);
    expect(sameGtin('', '0')).toBe(false);
  });
});

describe('flour', () => {
  const allergens = presetAllergens('us9').map((a) => ({ ...a, id: a.name }));
  it('plain or wheat flour is wheat; rice flour is not', () => {
    expect(suggestAllergens('enriched flour', allergens).suggestions.map((s) => s.allergenId)).toEqual(['Wheat']);
    expect(suggestAllergens('rice flour, wheat flour', allergens).suggestions.map((s) => s.allergenId)).toEqual(['Wheat']);
    expect(suggestAllergens('rice flour', allergens).suggestions).toEqual([]);
  });
});
