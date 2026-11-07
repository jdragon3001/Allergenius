// Builds the demo restaurant in the local database: `pnpm seed`. Rerunning replaces it.
// Sign in as demo@example.com / password123; guests see it at /r/demo.
// Pick Crustacean shellfish on the guest menu to see every state: red, can-be-made-without, shared station, safe, unverified.
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { presetAllergens } from '../src/lib/allergens.ts';

process.loadEnvFile('.env.local');
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const EMAIL = 'demo@example.com';
const PASSWORD = 'password123';
const admin = createClient(URL, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const db = createClient(URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });

const ok = async <R extends { data: unknown; error: unknown }>(p: PromiseLike<R>) => {
  const r = await p;
  if (r.error) throw r.error;
  return r.data as NonNullable<Extract<R, { error: null }>['data']>;
};

// Remove the previous demo. Its restaurant goes first, which cascades the sign-offs that block deleting the user.
const old = (await ok(admin.auth.admin.listUsers({ perPage: 1000 }))).users.find((u) => u.email === EMAIL);
if (old) {
  const owned = await ok(admin.from('members').select('restaurant_id').eq('user_id', old.id));
  await ok(admin.from('restaurants').delete().in('id', owned.map((m) => m.restaurant_id)));
  await ok(admin.auth.admin.deleteUser(old.id));
}
await ok(admin.from('restaurants').delete().eq('slug', 'demo'));

// Everything below runs as the demo owner, through the same row-level security the app uses.
await ok(admin.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true }));
await ok(db.auth.signInWithPassword({ email: EMAIL, password: PASSWORD }));
const rid = await ok(db.rpc('create_restaurant', {
  p_name: 'Harbor Lantern', p_slug: 'demo', p_display_name: 'Chef Sam', p_allergens: presetAllergens('us9', ['Molluscs', 'Coconut']),
})) as string;

// Logos: one for each theme, trimmed of the empty margins the originals came with.
const logo = async (file: string) => {
  const path = `${rid}/${file}`;
  const store = db.storage.from('logos');
  await ok(store.upload(path, readFileSync(new globalThis.URL(`demo-logos/${file}`, import.meta.url)), { contentType: 'image/png' }));
  return store.getPublicUrl(path).data.publicUrl;
};
await ok(db.from('restaurants').update({ logo_light: await logo('light.png'), logo_dark: await logo('dark.png') }).eq('id', rid));

const allergens = await ok(db.from('allergens').select('id, name').eq('restaurant_id', rid));
const A = Object.fromEntries(allergens.map((a) => [a.name, a.id as string]));

type Kind = 'contains' | 'may_contain';
// Invented demo data for a fictional restaurant, not any real kitchen's recipes.
const ITEMS: [name: string, brand: string | null, ingredients: string, tags: [string, Kind][]][] = [
  ['Spring roll wrappers', null, 'Wheat flour, water, salt.', [['Wheat', 'contains']]],
  ['Green cabbage', null, 'Cabbage.', []],
  ['Carrots', null, 'Carrots.', []],
  ['Shiitake mushrooms', null, 'Shiitake mushrooms.', []],
  ['Scallions', null, 'Scallions.', []],
  ['Garlic', null, 'Garlic.', []],
  ['Ginger', null, 'Ginger.', []],
  ['Canola oil', null, 'Canola oil.', []],
  ['Soy sauce', null, 'Water, soybeans, wheat, salt.', [['Soy', 'contains'], ['Wheat', 'contains']]],
  ['Rice vinegar', null, 'Rice vinegar.', []],
  ['Sugar', null, 'Cane sugar.', []],
  ['Cornstarch', null, 'Corn starch.', []],
  ['Sesame oil', null, 'Toasted sesame oil.', [['Sesame', 'contains']]],
  ['Chicken', null, 'Chicken.', []],
  ['Peanut butter', null, 'Roasted peanuts, salt.', [['Peanuts', 'contains']]],
  ['Coconut milk', null, 'Coconut, water.', [['Coconut', 'contains']]],
  ['Lemongrass', null, 'Lemongrass.', []],
  ['Wonton wrappers', null, 'Wheat flour, eggs, water, salt.', [['Wheat', 'contains'], ['Egg', 'contains']]],
  ['Sweet chili sauce', null, 'Red chili, sugar, vinegar, garlic, salt.', []],
  ['Dumpling wrappers', null, 'Wheat flour, water, salt.', [['Wheat', 'contains']]],
  ['Edamame', null, 'Edamame.', [['Soy', 'contains']]],
  ['White miso', null, 'Soybeans, rice, salt.', [['Soy', 'contains']]],
  // Left unsigned on purpose: a new supplier, so dishes using it show "Not verified".
  ['Truffle oil', null, 'Olive oil, truffle aroma.', []],
  ['Ground beef', null, 'Beef.', []],
  ['Gochujang', null, 'Red chili, rice, fermented soybeans, wheat, salt.', [['Soy', 'contains'], ['Wheat', 'contains']]],
  ['Egg whites', null, 'Egg whites.', [['Egg', 'contains']]],
  ['Sweet red bean paste', null, 'Adzuki beans, sugar.', []],
  ['Candied walnuts', null, 'Walnuts, sugar.', [['Tree nuts', 'contains']]],
  ['Shrimp', null, 'Shrimp.', [['Crustacean shellfish', 'contains']]],
  ['Fresh egg noodles', null, 'Wheat flour, eggs, water, salt.', [['Wheat', 'contains'], ['Egg', 'contains']]],
  ['Oyster sauce', null, 'Oyster extract, sugar, salt, cornstarch, soy sauce (soybeans, wheat).', [['Molluscs', 'contains'], ['Soy', 'contains'], ['Wheat', 'contains']]],
  ['Bean sprouts', null, 'Mung bean sprouts.', []],
  ['Broccoli', null, 'Broccoli.', []],
  ['White jasmine rice', null, 'Jasmine rice.', []],
  ['Chocolate cake batter', null, 'Dark chocolate, butter, eggs, sugar, wheat flour.', [['Milk', 'contains'], ['Egg', 'contains'], ['Wheat', 'contains']]],
  ['Dulce de leche', null, 'Milk, sugar.', [['Milk', 'contains']]],
  ['Vanilla ice cream', null, 'Cream, milk, sugar, egg yolks, vanilla.', [['Milk', 'contains'], ['Egg', 'contains']]],
  ['Dark chocolate pearls', null, 'Dark chocolate, sugar, soy lecithin. May contain milk.', [['Soy', 'contains'], ['Milk', 'may_contain']]],
  ['Lady fingers', null, 'Wheat flour, eggs, sugar.', [['Wheat', 'contains'], ['Egg', 'contains']]],
  ['Mascarpone', null, 'Cream, citric acid.', [['Milk', 'contains']]],
  ['Coffee', null, 'Brewed coffee.', []],
  ['Heavy cream', null, 'Cream.', [['Milk', 'contains']]],
  ['Cocoa powder', null, 'Cocoa.', []],
  ['Graham crackers', null, 'Whole wheat flour, sugar, honey, canola oil.', [['Wheat', 'contains']]],
  ['Butter', null, 'Cream, salt.', [['Milk', 'contains']]],
  ['Cream cheese', null, 'Milk, cream, cheese culture, salt.', [['Milk', 'contains']]],
  ['Eggs', null, 'Eggs.', [['Egg', 'contains']]],
  ['Vanilla', null, 'Vanilla extract.', []],
  ['Strawberries', null, 'Strawberries.', []],
];

const I: Record<string, string> = {};
for (const [name, brand, ingredients_text, tags] of ITEMS) {
  const item = await ok(db.from('items').insert({ restaurant_id: rid, name, brand, ingredients_text }).select('id').single());
  I[name] = item.id;
  if (tags.length) await ok(db.from('item_allergens').insert(tags.map(([a, kind]) => ({ item_id: item.id, allergen_id: A[a], kind }))));
}

// Order matters: a component can only use one listed above it.
const COMPONENTS: Record<string, string[]> = {
  'Spring roll filling': ['Green cabbage', 'Carrots', 'Shiitake mushrooms', 'Scallions', 'Ginger'],
  'Soy vinegar dipping sauce': ['Soy sauce', 'Rice vinegar', 'Sugar'],
  'House peanut sauce': ['Peanut butter', 'Coconut milk', 'Soy sauce', 'Sugar', 'Garlic'],
  'Truffle miso broth': ['White miso', 'Truffle oil', 'Ginger'],
  'Korean beef filling': ['Ground beef', 'Gochujang', 'Soy sauce', 'Sesame oil', 'Scallions', 'Garlic'],
  'Red bean sauce': ['Sweet red bean paste', 'Soy sauce', 'Sugar'],
  'Brown sauce': ['Soy sauce', 'Oyster sauce', 'Sugar', 'Cornstarch'],
  'Brown garlic sauce': ['Brown sauce', 'Garlic'],
  'Graham cracker base': ['Graham crackers', 'Butter', 'Sugar'],
  'Strawberry sauce': ['Strawberries', 'Sugar'],
  'Homemade whipped cream': ['Heavy cream', 'Sugar', 'Vanilla'],
};
const C: Record<string, string> = {};
for (const [name, parts] of Object.entries(COMPONENTS)) {
  const comp = await ok(db.from('components').insert({ restaurant_id: rid, name }).select('id').single());
  C[name] = comp.id;
  await ok(db.from('component_parts').insert(parts.map((p) => ({ component_id: comp.id, item_id: I[p] ?? null, child_component_id: C[p] ?? null }))));
}

// create_restaurant makes Fryer and Grill; this kitchen also has these.
await ok(db.from('stations').insert(['Wok', 'Steamer'].map((name) => ({ restaurant_id: rid, name }))));
const S = Object.fromEntries((await ok(db.from('stations').select('id, name').eq('restaurant_id', rid))).map((x) => [x.name, x.id as string]));

// A part is an item or component name; a removal note makes it removable.
type Part = string | [name: string, removalNote: string];
// Shared stations a dish is cooked at; `separate` = the kitchen can cook it apart on request.
type Use = [station: 'Fryer' | 'Grill / flat-top' | 'Wok' | 'Steamer', separate?: true];
const RICE = 'Served with white jasmine rice, one rice for two guests.';
const DISHES: { name: string; section: string; description: string; parts: Part[]; shared: Use[] }[] = [
  { name: 'Garden Crisp Rolls', section: 'Appetizers', description: 'Soy vinegar dipping sauce.',
    parts: ['Spring roll wrappers', 'Spring roll filling', 'Canola oil', ['Soy vinegar dipping sauce', 'Ask for it without the dipping sauce']], shared: [['Fryer']] },
  { name: 'Lemongrass Chicken Skewers', section: 'Appetizers', description: 'House peanut sauce.',
    parts: ['Chicken', 'Lemongrass', 'Garlic', ['House peanut sauce', 'Ask for it without the peanut sauce']], shared: [['Grill / flat-top']] },
  { name: 'Golden Chicken Pockets', section: 'Appetizers', description: 'Sweet chili sauce.',
    parts: ['Wonton wrappers', 'Chicken', 'Scallions', 'Canola oil', ['Sweet chili sauce', 'Ask for it without the chili sauce']], shared: [['Fryer']] },
  { name: 'Green Bean Dumplings', section: 'Appetizers', description: 'Truffle miso broth.',
    parts: ['Dumpling wrappers', 'Edamame', 'Truffle miso broth'], shared: [['Steamer']] },
  { name: 'Spiced Beef Dumplings', section: 'Appetizers', description: 'Steamed.',
    parts: ['Dumpling wrappers', 'Korean beef filling'], shared: [['Steamer']] },
  { name: 'Walnut Glazed Chicken', section: 'Entrees', description: `Red bean sauce and candied walnuts. ${RICE}`,
    parts: ['Chicken', 'Egg whites', 'Cornstarch', 'Canola oil', 'Red bean sauce', ['Candied walnuts', 'Ask for it without the candied walnuts'], 'White jasmine rice'],
    shared: [['Fryer'], ['Wok']] },
  { name: 'Garlic Shrimp Noodles', section: 'Entrees', description: `Fresh egg noodles, brown sauce. ${RICE}`,
    parts: ['Shrimp', 'Fresh egg noodles', 'Brown sauce', 'Bean sprouts', 'Scallions', 'White jasmine rice'], shared: [['Wok']] },
  { name: 'Charred Chicken and Greens', section: 'Entrees', description: `Broccoli, brown garlic sauce. ${RICE}`,
    parts: ['Chicken', 'Broccoli', 'Brown garlic sauce', 'White jasmine rice'], shared: [['Wok', true]] },
  { name: 'Molten Chocolate Cake', section: 'Dessert', description: 'Dulce de leche sauce, vanilla ice cream, dark chocolate pearls.',
    parts: ['Chocolate cake batter', ['Dulce de leche', 'Ask for it without the dulce de leche'], ['Vanilla ice cream', 'Ask for it without the ice cream'], ['Dark chocolate pearls', 'Ask for it without the chocolate pearls']], shared: [] },
  { name: 'Tiramisu', section: 'Dessert', description: 'Lady fingers, mascarpone, coffee, heavy cream, cocoa powder.',
    parts: ['Lady fingers', 'Mascarpone', 'Coffee', 'Heavy cream', 'Eggs', 'Cocoa powder'], shared: [] },
  { name: 'Strawberry Cheesecake', section: 'Dessert', description: 'Graham cracker base, strawberry sauce, homemade whipped cream.',
    parts: ['Graham cracker base', 'Cream cheese', 'Eggs', 'Sugar', 'Vanilla', ['Strawberry sauce', 'Ask for it without the strawberry sauce'], ['Homemade whipped cream', 'Ask for it without the whipped cream']], shared: [] },
];

const dishIds: string[] = [];
for (const d of DISHES) {
  const dish = await ok(db.from('dishes').insert({
    restaurant_id: rid, name: d.name, section: d.section, description: d.description, active: true,
  }).select('id').single());
  dishIds.push(dish.id);
  await ok(db.from('dish_parts').insert(d.parts.map((p) => {
    const [name, removal_note] = typeof p === 'string' ? [p, null] : p;
    return { dish_id: dish.id, item_id: I[name] ?? null, component_id: C[name] ?? null, removable: !!removal_note, removal_note };
  })));
  if (d.shared.length) await ok(db.from('dish_stations').insert(d.shared.map(([name, separate]) => ({ dish_id: dish.id, station_id: S[name], separate: !!separate }))));
  await ok(db.from('dishes').update({ stations_answered: true }).eq('id', dish.id));
}

// Sign off last, after every part exists, so no sign-off predates the facts it covers.
const sign = async (table: 'items' | 'components' | 'dishes', type: 'item' | 'component' | 'dish', ids: string[]) => {
  const rows = await ok(db.from(table).select('id, facts_changed_at').in('id', ids));
  await ok(db.from('signoffs').insert(rows.map((r) => ({ restaurant_id: rid, target_type: type, target_id: r.id, seen_facts_at: r.facts_changed_at }))));
};
await sign('items', 'item', Object.entries(I).filter(([n]) => n !== 'Truffle oil').map(([, id]) => id));
await sign('components', 'component', Object.values(C));
await sign('dishes', 'dish', dishIds);

console.log(`Demo ready: sign in as ${EMAIL} / ${PASSWORD}. Guest menu: /r/demo`);
