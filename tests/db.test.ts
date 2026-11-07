// Runs against the local Supabase stack (`supabase start`). Each test builds its own restaurants and users.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const env = Object.fromEntries(
  readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
);
const URL = env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const admin = createClient(URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const uid = () => Math.random().toString(36).slice(2, 10);

async function user(): Promise<SupabaseClient> {
  const email = `t-${uid()}@example.com`;
  const password = 'password-123456';
  const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error: e2 } = await c.auth.signInWithPassword({ email, password });
  if (e2) throw e2;
  return c;
}

async function restaurant(owner: SupabaseClient) {
  const slug = `r-${uid()}`;
  const { data: id, error } = await owner.rpc('create_restaurant', {
    p_name: 'Test Diner', p_slug: slug, p_display_name: 'Chef Mike',
    p_allergens: [{ name: 'Mustard', keywords: ['mustard'] }],
  });
  if (error) throw error;
  const { data: allergen } = await owner.from('allergens').select('id').eq('restaurant_id', id).single();
  return { id: id as string, slug, allergenId: allergen!.id as string };
}

const one = async <T>(p: PromiseLike<{ data: T | null; error: unknown }>) => {
  const { data, error } = await p;
  if (error) throw error;
  return data as T;
};
const changedAt = async (c: SupabaseClient, table: string, id: string) =>
  (await one(c.from(table).select('facts_changed_at').eq('id', id).single<{ facts_changed_at: string }>())).facts_changed_at;

describe('restaurant isolation', () => {
  it("one restaurant can't read or write another's data", async () => {
    const a = await user();
    const b = await user();
    const ra = await restaurant(a);
    await restaurant(b);
    await one(a.from('items').insert({ restaurant_id: ra.id, name: 'Secret sauce' }));

    expect((await b.from('items').select('id').eq('restaurant_id', ra.id)).data).toEqual([]);
    expect((await b.from('items').insert({ restaurant_id: ra.id, name: 'x' })).error).not.toBeNull();
    expect((await b.from('members').select('*').eq('restaurant_id', ra.id)).data).toEqual([]);
  });

  it('staff who join by code can read but not edit', async () => {
    const owner = await user();
    const r = await restaurant(owner);
    const code = (await one(owner.from('restaurants').select('join_code').eq('id', r.id).single<{ join_code: string }>())).join_code;
    const staff = await user();
    await one(staff.rpc('join_restaurant', { p_code: code.toUpperCase(), p_display_name: 'Sam' }));

    expect((await staff.from('allergens').select('id').eq('restaurant_id', r.id)).data).toHaveLength(1);
    expect((await staff.from('items').insert({ restaurant_id: r.id, name: 'x' })).error).not.toBeNull();
    const promote = await staff.from('members').update({ role: 'owner' }).eq('restaurant_id', r.id).select();
    expect(promote.data ?? []).toEqual([]);
  });

  it('guests see only the public menu snapshot, never the tables or drafts', async () => {
    const owner = await user();
    const r = await restaurant(owner);
    await one(owner.from('dishes').insert([
      { restaurant_id: r.id, name: 'Live dish', active: true },
      { restaurant_id: r.id, name: 'Draft dish', active: false },
    ]));
    const guest = createClient(URL, ANON, { auth: { persistSession: false } });

    expect((await guest.from('dishes').select('id').eq('restaurant_id', r.id)).data ?? []).toEqual([]);
    const pub = await one(guest.rpc('menu_snapshot', { p_slug: r.slug })) as { dishes: { name: string }[] };
    expect(pub.dishes.map((d) => d.name)).toEqual(['Live dish']);
    const own = await one(owner.rpc('menu_snapshot', { p_slug: r.slug })) as { dishes: { name: string }[] };
    expect(own.dishes.map((d) => d.name).sort()).toEqual(['Draft dish', 'Live dish']);
  });
});

describe('sign-offs', () => {
  it('record the signer from the server and can never be edited or deleted', async () => {
    const owner = await user();
    const r = await restaurant(owner);
    const item = await one(owner.from('items').insert({ restaurant_id: r.id, name: 'Mayo' }).select('id').single<{ id: string }>());
    const s = await one(owner.from('signoffs')
      .insert({ restaurant_id: r.id, target_type: 'item', target_id: item.id, signer_name: 'Someone Else', seen_facts_at: await changedAt(owner, 'items', item.id) })
      .select('*').single<{ id: string; signer_name: string }>());
    expect(s.signer_name).toBe('Chef Mike');

    await owner.from('signoffs').update({ signed_at: '2030-01-01' }).eq('id', s.id);
    await owner.from('signoffs').delete().eq('id', s.id);
    const after = await one(owner.from('signoffs').select('signed_at').eq('id', s.id).single<{ signed_at: string }>());
    expect(after.signed_at.startsWith('2030')).toBe(false);
  });

  it("can't sign off another restaurant's item through your own restaurant", async () => {
    const a = await user();
    const b = await user();
    const ra = await restaurant(a);
    const rb = await restaurant(b);
    const item = await one(a.from('items').insert({ restaurant_id: ra.id, name: 'Mayo' }).select('id').single<{ id: string }>());
    const res = await b.from('signoffs').insert({ restaurant_id: rb.id, target_type: 'item', target_id: item.id, seen_facts_at: new Date().toISOString() });
    expect(res.error?.message).toMatch(/not in this restaurant/);
  });
});

describe('sign-off integrity', () => {
  it('rejects a sign-off on facts that changed after the signer loaded them', async () => {
    const o = await user();
    const r = await restaurant(o);
    const item = await one(o.from('items').insert({ restaurant_id: r.id, name: 'Mayo' }).select('id').single<{ id: string }>());
    const seen = await changedAt(o, 'items', item.id);
    await one(o.from('item_allergens').insert({ item_id: item.id, allergen_id: r.allergenId, kind: 'contains' }));
    const res = await o.from('signoffs').insert({ restaurant_id: r.id, target_type: 'item', target_id: item.id, seen_facts_at: seen });
    expect(res.error?.message).toMatch(/changed since you opened it/);
  });

  it('stamps the expiry at signing time', async () => {
    const o = await user();
    const r = await restaurant(o);
    const item = await one(o.from('items').insert({ restaurant_id: r.id, name: 'Mayo' }).select('id').single<{ id: string }>());
    const s = await one(o.from('signoffs').insert({ restaurant_id: r.id, target_type: 'item', target_id: item.id, seen_facts_at: await changedAt(o, 'items', item.id) })
      .select('signed_at, expires_at').single<{ signed_at: string; expires_at: string }>());
    expect(Math.round((Date.parse(s.expires_at) - Date.parse(s.signed_at)) / 86_400_000)).toBe(90);
  });

  it('moving an allergen tag to another item voids the sign-off of the item it left', async () => {
    const o = await user();
    const r = await restaurant(o);
    const [x, y] = await one(o.from('items').insert([{ restaurant_id: r.id, name: 'X' }, { restaurant_id: r.id, name: 'Y' }]).select('id')) as { id: string }[];
    await one(o.from('item_allergens').insert({ item_id: x.id, allergen_id: r.allergenId, kind: 'contains' }));
    const before = await changedAt(o, 'items', x.id);
    await one(o.from('item_allergens').update({ item_id: y.id }).eq('item_id', x.id));
    expect(await changedAt(o, 'items', x.id)).not.toBe(before);
  });
});

describe('change tracking', () => {
  it('only facts a sign-off vouches for move facts_changed_at', async () => {
    const o = await user();
    const r = await restaurant(o);
    const item = await one(o.from('items').insert({ restaurant_id: r.id, name: 'Mayo', ingredients_text: 'oil' }).select('id').single<{ id: string }>());
    const comp = await one(o.from('components').insert({ restaurant_id: r.id, name: 'Aioli' }).select('id').single<{ id: string }>());
    const dish = await one(o.from('dishes').insert({ restaurant_id: r.id, name: 'Fries' }).select('id').single<{ id: string }>());
    await one(o.from('component_parts').insert({ component_id: comp.id, item_id: item.id }));
    await one(o.from('dish_parts').insert({ dish_id: dish.id, component_id: comp.id, removable: true }));

    const [i0, c0, d0] = [await changedAt(o, 'items', item.id), await changedAt(o, 'components', comp.id), await changedAt(o, 'dishes', dish.id)];

    await one(o.from('items').update({ name: 'Mayo (renamed)' }).eq('id', item.id));
    await one(o.from('dishes').update({ price: '$9', description: 'Crispy' }).eq('id', dish.id));
    expect(await changedAt(o, 'items', item.id)).toBe(i0);
    expect(await changedAt(o, 'dishes', dish.id)).toBe(d0);

    await one(o.from('item_allergens').insert({ item_id: item.id, allergen_id: r.allergenId, kind: 'contains' }));
    expect(await changedAt(o, 'items', item.id)).not.toBe(i0);

    await one(o.from('component_parts').delete().eq('component_id', comp.id));
    expect(await changedAt(o, 'components', comp.id)).not.toBe(c0);
    expect(await changedAt(o, 'dishes', dish.id)).toBe(d0); // dish isn't re-signed for a component change

    const station = await one(o.from('stations').select('id').eq('restaurant_id', r.id).limit(1).single<{ id: string }>());
    await one(o.from('dish_stations').insert({ dish_id: dish.id, station_id: station.id }));
    const d1 = await changedAt(o, 'dishes', dish.id);
    expect(d1).not.toBe(d0);

    // Listing an allergen on a station by hand changes the facts of every dish cooked there.
    await one(o.from('stations').update({ allergen_ids: [r.allergenId] }).eq('id', station.id));
    const d2 = await changedAt(o, 'dishes', dish.id);
    expect(d2).not.toBe(d1);

    // Answering "which stations" is a fact too: a sign-off from before the answer must not count.
    await one(o.from('dishes').update({ stations_answered: true }).eq('id', dish.id));
    expect(await changedAt(o, 'dishes', dish.id)).not.toBe(d2);
  });

  it("rejects cooking a dish at another restaurant's station", async () => {
    const a = await user();
    const b = await user();
    const ra = await restaurant(a);
    const rb = await restaurant(b);
    const theirs = await one(b.from('stations').select('id').eq('restaurant_id', rb.id).limit(1).single<{ id: string }>());
    const dish = await one(a.from('dishes').insert({ restaurant_id: ra.id, name: 'Fries' }).select('id').single<{ id: string }>());
    const res = await a.from('dish_stations').insert({ dish_id: dish.id, station_id: theirs.id });
    expect(res.error?.message).toMatch(/another restaurant/);
  });

  it("rejects using another restaurant's component in a dish", async () => {
    const a = await user();
    const b = await user();
    const ra = await restaurant(a);
    const rb = await restaurant(b);
    const theirs = await one(b.from('components').insert({ restaurant_id: rb.id, name: 'Their aioli' }).select('id').single<{ id: string }>());
    const dish = await one(a.from('dishes').insert({ restaurant_id: ra.id, name: 'Fries' }).select('id').single<{ id: string }>());
    const res = await a.from('dish_parts').insert({ dish_id: dish.id, component_id: theirs.id });
    expect(res.error?.message).toMatch(/another restaurant/);
  });

  it('rejects a component that contains itself', async () => {
    const o = await user();
    const r = await restaurant(o);
    const [x, y] = await one(o.from('components').insert([{ restaurant_id: r.id, name: 'X' }, { restaurant_id: r.id, name: 'Y' }]).select('id')) as { id: string }[];
    await one(o.from('component_parts').insert({ component_id: x.id, child_component_id: y.id }));
    const res = await o.from('component_parts').insert({ component_id: y.id, child_component_id: x.id });
    expect(res.error?.message).toMatch(/contain itself/);
  });
});
