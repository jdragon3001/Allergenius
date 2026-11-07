// Deterministic keyword tagging. It only ever suggests: a person confirms every item's allergens.
// Over-tagging is the safe direction; exclusions list only phrases that are genuinely not the allergen.

type Def = { keywords: string[]; exclude?: string[] };

const NUTS = ['nut', 'almond', 'cashew', 'walnut', 'pecan', 'pistachio', 'hazelnut', 'filbert', 'macadamia',
  'brazil nut', 'pine nut', 'pignoli', 'chestnut', 'praline', 'marzipan', 'gianduja', 'tree nut', 'nut butter', 'nut paste'];
const CRUSTACEANS = ['shellfish', 'crustacean', 'shrimp', 'prawn', 'crab', 'lobster', 'crawfish', 'crayfish', 'langoustine', 'krill', 'scampi'];
const WHEAT = ['wheat', 'flour', 'semolina', 'durum', 'spelt', 'farina', 'farro', 'bulgur', 'couscous', 'seitan',
  'einkorn', 'emmer', 'kamut', 'triticale', 'graham', 'gluten', 'breadcrumb', 'bread crumb', 'panko', 'soy sauce', 'shoyu'];
const NOT_WHEAT = ['buckwheat', ...['mustard', 'rice', 'corn', 'almond', 'coconut', 'chickpea', 'gram', 'tapioca',
  'potato', 'soy', 'oat', 'buckwheat', 'cassava', 'sorghum', 'teff', 'quinoa', 'millet', 'lupin'].map((f) => `${f} flour`)];
const MILK_EXCLUDE = ['cocoa butter', 'cacao butter', 'shea butter', 'peanut butter', 'nut butter', 'apple butter',
  'almond butter', 'cashew butter', 'sunflower butter', 'cream of tartar', 'coconut milk', 'coconut cream',
  'almond milk', 'oat milk', 'soy milk', 'rice milk', 'cashew milk'];

export const LIBRARY: Record<string, Def> = {
  Milk: {
    keywords: ['milk', 'butter', 'buttermilk', 'cream', 'cheese', 'casein', 'caseinate', 'whey', 'lactose',
      'lactalbumin', 'lactoglobulin', 'ghee', 'yogurt', 'yoghurt', 'curd', 'custard', 'kefir', 'half-and-half',
      'dairy', 'milkfat', 'paneer', 'ricotta', 'mozzarella', 'parmesan', 'cheddar', 'feta', 'mascarpone', 'queso',
      'dulce de leche', 'gouda', 'brie', 'camembert', 'gruyere', 'provolone', 'pecorino', 'romano', 'asiago', 'manchego',
      'burrata', 'halloumi', 'cotija', 'labneh', 'quark', 'lactis'],
    exclude: MILK_EXCLUDE,
  },
  Egg: { keywords: ['egg', 'yolk', 'albumin', 'albumen', 'mayonnaise', 'mayo', 'meringue', 'ovalbumin', 'lysozyme', 'eggnog', 'aioli'] },
  Fish: {
    keywords: ['fish', 'anchovy', 'anchovies', 'cod', 'salmon', 'tuna', 'tilapia', 'pollock', 'haddock', 'halibut',
      'trout', 'catfish', 'mahi', 'snapper', 'sardine', 'mackerel', 'herring', 'swordfish', 'flounder', 'worcestershire',
      'bass', 'bonito', 'roe', 'caviar', 'eel', 'perch', 'hake', 'pike', 'grouper', 'dashi', 'surimi'],
  },
  'Crustacean shellfish': { keywords: CRUSTACEANS },
  'Tree nuts': { keywords: NUTS },
  Peanuts: { keywords: ['peanut', 'groundnut', 'arachis', 'beer nut', 'monkey nut'] },
  Wheat: { keywords: WHEAT, exclude: NOT_WHEAT },
  Soy: {
    keywords: ['soy', 'soya', 'soybean', 'edamame', 'tofu', 'tempeh', 'miso', 'tamari', 'shoyu'],
    exclude: ['soybean oil', 'soy oil'],
  },
  Sesame: { keywords: ['sesame', 'tahini', 'benne', 'gingelly', 'halvah', 'halva'] },
  Mustard: { keywords: ['mustard', 'dijon'] },
  Celery: { keywords: ['celery', 'celeriac'] },
  'Cereals containing gluten': { keywords: [...WHEAT, 'barley', 'rye', 'oat', 'malt'], exclude: NOT_WHEAT.filter((f) => f !== 'oat flour') },
  Sulphites: {
    keywords: ['sulphite', 'sulfite', 'sulfur dioxide', 'sulphur dioxide', 'metabisulfite', 'metabisulphite',
      'bisulfite', 'bisulphite', 'e220', 'e221', 'e222', 'e223', 'e224', 'e226', 'e227', 'e228'],
  },
  Lupin: { keywords: ['lupin', 'lupine'] },
  Molluscs: {
    keywords: ['shellfish', 'mollusc', 'mollusk', 'cuttlefish', 'conch', 'clam', 'mussel', 'oyster', 'scallop', 'squid', 'calamari', 'octopus', 'snail', 'escargot', 'abalone', 'cockle', 'whelk'],
  },
  // Not legally required in the US or EU, but guests ask about them often.
  Corn: { keywords: ['corn', 'maize', 'cornstarch', 'corn starch', 'cornmeal', 'polenta', 'grits', 'hominy', 'masa', 'dextrose', 'maltodextrin', 'corn syrup'] },
  Coconut: { keywords: ['coconut', 'copra'] },
  Garlic: { keywords: ['garlic'] },
  Onion: { keywords: ['onion', 'shallot', 'leek', 'scallion', 'chive'] },
  Buckwheat: { keywords: ['buckwheat', 'soba', 'kasha'] },
  Peas: { keywords: ['pea', 'split pea', 'chickpea', 'garbanzo'] },
  Kiwi: { keywords: ['kiwi'] },
  Nightshades: { keywords: ['tomato', 'potato', 'eggplant', 'aubergine', 'bell pepper', 'paprika', 'cayenne', 'chili', 'chile', 'pimento', 'tomatillo', 'goji'] },
};
LIBRARY.Gluten = LIBRARY['Cereals containing gluten'];
LIBRARY.Eggs = LIBRARY.Egg;
LIBRARY.Crustaceans = LIBRARY['Crustacean shellfish'];
LIBRARY.Nuts = LIBRARY['Tree nuts'];
LIBRARY.Soybeans = LIBRARY.Soy;

export const PRESETS = {
  us9: ['Milk', 'Egg', 'Fish', 'Crustacean shellfish', 'Tree nuts', 'Peanuts', 'Wheat', 'Soy', 'Sesame'],
  eu14: ['Cereals containing gluten', 'Crustaceans', 'Eggs', 'Fish', 'Peanuts', 'Soybeans', 'Milk', 'Nuts',
    'Celery', 'Mustard', 'Sesame', 'Sulphites', 'Lupin', 'Molluscs'],
} as const;
/** Everything Setup and Settings offer as a tick box: US 9, the EU 14 under their US names, then common extras. */
export const FULL_LIST = ['Milk', 'Egg', 'Fish', 'Crustacean shellfish', 'Molluscs', 'Tree nuts', 'Peanuts', 'Wheat', 'Gluten',
  'Soy', 'Sesame', 'Mustard', 'Celery', 'Lupin', 'Sulphites', 'Corn', 'Coconut', 'Garlic', 'Onion', 'Buckwheat', 'Peas', 'Kiwi', 'Nightshades'];
/** The EU 14 as FULL_LIST names, for the one-tap EU/UK selection. */
export const EU14 = ['Gluten', 'Crustacean shellfish', 'Egg', 'Fish', 'Peanuts', 'Soy', 'Milk', 'Tree nuts', 'Celery', 'Mustard',
  'Sesame', 'Sulphites', 'Lupin', 'Molluscs'];
export type PresetKey = keyof typeof PRESETS;

export function presetAllergens(preset: PresetKey, extras: string[] = []) {
  const names = [...new Set([...PRESETS[preset], ...extras])];
  return names.map((name) => ({ name, keywords: defaultKeywords(name) }));
}

/** Library keywords for a known allergen; a custom allergen starts with its own name as the keyword. */
export function defaultKeywords(name: string): string[] {
  const hit = Object.entries(LIBRARY).find(([k]) => k.toLowerCase() === name.trim().toLowerCase());
  return hit ? hit[1].keywords : [name.trim().toLowerCase()];
}

const VAGUE = ['natural flavor', 'natural flavour', 'artificial flavor', 'flavoring', 'flavouring', 'spice',
  'seasoning', 'vegetable oil', 'modified food starch', 'food starch', 'hydrolyzed vegetable protein',
  'hydrolyzed protein', 'lecithin', 'malt', 'vegetable broth', 'stock'];
// A precautionary statement only counts as one when it starts a sentence or line. Mid-list ("flour, may contain
// peanuts, milk powder") is ambiguous, so it stays in the main text and everything there is tagged "contains".
const MAY_CONTAIN = /(?:^|[.\n])\s*(?:may contain|may also contain|processed in a facility|produced in a facility|manufactured in a facility|manufactured on (?:shared )?equipment|made on (?:shared )?equipment|processed on (?:shared )?equipment)[^.\n]*/gi;

export type Allergen = { id: string; name: string; keywords: string[] };
export type Suggestion = { allergenId: string; kind: 'contains' | 'may_contain'; terms: string[] };

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const findTerms = (text: string, keywords: string[]) =>
  keywords.filter((k) => new RegExp(`\\b${esc(k.toLowerCase())}(?:e?s)?\\b`, 'i').test(text));

function strip(text: string, phrases: string[]) {
  return phrases.reduce((t, p) => t.replace(new RegExp(`\\b${esc(p)}s?\\b`, 'gi'), ' '), text);
}

export function suggestAllergens(ingredients: string, allergens: Allergen[]) {
  const text = ingredients.toLowerCase().replace(/-/g, ' ');
  const mayText = (text.match(MAY_CONTAIN) ?? []).join(' ');
  const mainText = text.replace(MAY_CONTAIN, ' ');
  const suggestions: Suggestion[] = [];
  const notes: string[] = [];

  for (const a of allergens) {
    const exclude = LIBRARY[a.name]?.exclude ?? [];
    const terms = findTerms(strip(mainText, exclude), a.keywords);
    if (terms.length) {
      suggestions.push({ allergenId: a.id, kind: 'contains', terms });
      continue;
    }
    const mayTerms = findTerms(strip(mayText, exclude), a.keywords);
    if (mayTerms.length) suggestions.push({ allergenId: a.id, kind: 'may_contain', terms: mayTerms });
  }
  if (/\bsoy(bean)? oil\b/.test(text)) {
    notes.push('Soybean oil was not tagged as soy: highly refined oils are exempt under US law. Tag it if this oil is not highly refined.');
  }
  if (text.trim() && !suggestions.length) {
    notes.push('No allergens matched. If the label is not in English or uses unusual names, set each allergen by hand.');
  }
  const flags = VAGUE.filter((v) => new RegExp(`\\b${esc(v)}s?\\b`, 'i').test(text));
  return { suggestions, flags, notes };
}
