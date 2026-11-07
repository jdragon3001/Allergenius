'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { TABLE_COOKIE } from '@/lib/table-mode';
import { defaultKeywords } from '@/lib/allergens';
import { getEditor, getCtx, type Ctx } from '@/lib/session';
import { supabaseServer } from '@/lib/supabase/server';

type FormState = { error?: string } | undefined;
const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const opt = (f: FormData, k: string) => str(f, k) || null;
const ok = <T>({ data, error }: { data: T; error: { message: string } | null }) => {
  if (error) throw new Error(error.message);
  return data as NonNullable<T>;
};
const done = () => revalidatePath('/admin', 'layout');

// ---------- auth & onboarding ----------

export async function signIn(_: FormState, f: FormData): Promise<FormState> {
  const supabase = await supabaseServer();
  const creds = { email: str(f, 'email'), password: str(f, 'password') };
  const { error } = str(f, 'mode') === 'signup'
    ? await supabase.auth.signUp(creds)
    : await supabase.auth.signInWithPassword(creds);
  if (error) return { error: error.message };
  redirect('/admin');
}

export async function signOut() {
  await (await supabaseServer()).auth.signOut();
  (await cookies()).delete(TABLE_COOKIE);
  redirect('/login');
}

/** Hands this device to guests: signs it out, so nobody at the table can reach the admin side, and remembers which menu to show. */
export async function startTableMode() {
  const ctx = await getCtx();
  // Local scope: the chef's phone and every other device stay signed in.
  await ctx.supabase.auth.signOut({ scope: 'local' });
  (await cookies()).set(TABLE_COOKIE, ctx.restaurant.slug, { path: '/', maxAge: 60 * 60 * 24 * 400, sameSite: 'lax' });
  redirect(`/r/${ctx.restaurant.slug}`);
}

export async function createRestaurant(_: FormState, f: FormData): Promise<FormState> {
  const supabase = await supabaseServer();
  const slug = str(f, 'slug').toLowerCase();
  const names = [...new Set(f.getAll('allergen').map(String))];
  if (!names.length) return { error: 'Pick at least one allergen to track.' };
  const { error } = await supabase.rpc('create_restaurant', {
    p_name: str(f, 'name'),
    p_slug: slug,
    p_display_name: str(f, 'display_name'),
    p_allergens: names.map((name) => ({ name, keywords: defaultKeywords(name) })),
  });
  if (error) return { error: error.code === '23505' ? 'That web address is taken. Try another.' : error.message };
  redirect('/admin');
}

export async function joinRestaurant(_: FormState, f: FormData): Promise<FormState> {
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc('join_restaurant', { p_code: str(f, 'code'), p_display_name: str(f, 'display_name') });
  if (error) return { error: error.message.includes('invalid join code') ? 'That code is not right.' : error.message };
  redirect('/admin');
}

// ---------- sign-off ----------

export async function signOff(_: FormState, f: FormData): Promise<FormState> {
  const { supabase, restaurant } = await getEditor();
  const { error } = await supabase.from('signoffs').insert({
    restaurant_id: restaurant.id,
    target_type: str(f, 'target_type'),
    target_id: str(f, 'target_id'),
    seen_facts_at: str(f, 'seen_facts_at'),
  });
  done();
  if (error?.message.includes('changed since you opened it')) {
    return { error: 'This changed while you were looking at it. Check the updated version, then confirm again.' };
  }
  if (error) return { error: error.message };
}

// ---------- items ----------

export async function saveItem(f: FormData) {
  const { supabase, restaurant } = await getEditor();
  const fields = {
    name: str(f, 'name'),
    brand: opt(f, 'brand'),
    gtin: opt(f, 'gtin'),
    ingredients_text: opt(f, 'ingredients_text'),
    source: str(f, 'source') || 'manual',
    source_date: opt(f, 'source_date'),
    label_photo_path: opt(f, 'label_photo_path'),
  };
  let id = str(f, 'id');
  if (id) ok(await supabase.from('items').update(fields).eq('id', id));
  else id = ok(await supabase.from('items').insert({ ...fields, restaurant_id: restaurant.id }).select('id').single()).id;

  // Write only allergen rows that actually changed: every write voids the item's sign-off.
  const current = ok(await supabase.from('item_allergens').select('allergen_id, kind').eq('item_id', id)) ?? [];
  const now = new Map(current.map((r) => [r.allergen_id as string, r.kind as string]));
  for (const [key, value] of f.entries()) {
    if (!key.startsWith('allergen:')) continue;
    const allergenId = key.slice(9);
    const kind = String(value);
    if ((now.get(allergenId) ?? 'none') === kind) continue;
    if (kind === 'none') ok(await supabase.from('item_allergens').delete().eq('item_id', id).eq('allergen_id', allergenId));
    else ok(await supabase.from('item_allergens').upsert({ item_id: id, allergen_id: allergenId, kind }));
  }
  if (str(f, 'and_sign') === '1') {
    // The signer is looking at exactly what they just saved.
    const { facts_changed_at } = ok(await supabase.from('items').select('facts_changed_at').eq('id', id).single());
    ok(await supabase.from('signoffs').insert({ restaurant_id: restaurant.id, target_type: 'item', target_id: id, seen_facts_at: facts_changed_at }));
  }
  done();
  // Started from a dish or recipe: put the new ingredient in it and go back there.
  const attach = str(f, 'attach');
  if (attach && !str(f, 'id')) redirect(await attachPart(supabase, attach, { item: id }));
  redirect(`/admin/items/${id}`);
}

/** Adds a new part to the dish or recipe named by `parent` ("dish:<id>" / "component:<id>"); returns that page. */
async function attachPart(supabase: Ctx['supabase'], parent: string, part: { item?: string; component?: string }) {
  const [kind, id] = parent.split(':');
  if (kind === 'dish') {
    ok(await supabase.from('dish_parts').insert({ dish_id: id, item_id: part.item ?? null, component_id: part.component ?? null }));
  } else if (kind === 'component') {
    ok(await supabase.from('component_parts').insert({ component_id: id, item_id: part.item ?? null, child_component_id: part.component ?? null }));
  } else throw new Error('bad parent');
  done();
  return `/admin/${kind === 'dish' ? 'dishes' : 'components'}/${id}`;
}

export async function deleteRow(f: FormData) {
  const { supabase } = await getEditor();
  const table = str(f, 'table');
  if (!['items', 'components', 'dishes'].includes(table)) throw new Error('bad table');
  ok(await supabase.from(table).delete().eq('id', str(f, 'id')));
  done();
  redirect(`/admin/${table === 'items' ? 'items' : table}`);
}

// ---------- components ----------

export async function createComponent(f: FormData) {
  const { supabase, restaurant } = await getEditor();
  const { id } = ok(await supabase.from('components').insert({ restaurant_id: restaurant.id, name: str(f, 'name') }).select('id').single());
  redirect(`/admin/components/${id}`);
}

export async function renameComponent(f: FormData) {
  const { supabase } = await getEditor();
  ok(await supabase.from('components').update({ name: str(f, 'name') }).eq('id', str(f, 'id')));
  done();
}

export async function removeComponentPart(f: FormData) {
  const { supabase } = await getEditor();
  ok(await supabase.from('component_parts').delete().eq('id', str(f, 'id')));
  done();
}

// ---------- dishes ----------

export async function createDish(f: FormData) {
  const { supabase, restaurant } = await getEditor();
  const { id } = ok(await supabase.from('dishes')
    .insert({ restaurant_id: restaurant.id, name: str(f, 'name'), section: str(f, 'section') || 'Menu' }).select('id').single());
  redirect(`/admin/dishes/${id}`);
}

export async function updateDish(f: FormData) {
  const { supabase } = await getEditor();
  ok(await supabase.from('dishes').update({
    name: str(f, 'name'),
    section: str(f, 'section') || 'Menu',
    description: opt(f, 'description'),
    price: opt(f, 'price'),
    active: f.get('active') === 'on',
  }).eq('id', str(f, 'id')));
  done();
}

export async function updateDishPart(f: FormData) {
  const { supabase } = await getEditor();
  ok(await supabase.from('dish_parts')
    .update({ removable: f.get('removable') === 'on' })
    .eq('id', str(f, 'id')));
  done();
}

/** Adds an existing ingredient ("item:<id>") or component ("component:<id>") to a dish or component. */
export async function addPart(parent: string, part: string) {
  const { supabase } = await getEditor();
  const [kind, id] = part.split(':');
  if (kind !== 'item' && kind !== 'component') throw new Error('bad part');
  await attachPart(supabase, parent, kind === 'item' ? { item: id } : { component: id });
}

/** Creates an ingredient or component in place and adds it to the dish or component it was started from. */
export async function createPart(p: {
  parent: string; kind: 'item' | 'component'; name: string; sign: boolean;
  allergens: (readonly [string, 'contains' | 'may_contain'])[]; parts: string[];
}): Promise<FormState> {
  const { supabase, restaurant } = await getEditor();
  const name = p.name.trim();
  if (!name) return { error: 'Give it a name.' };
  const newItem = async (n: string) => ok(await supabase.from('items').insert({ restaurant_id: restaurant.id, name: n, source: 'manual' }).select('id').single()).id as string;

  let id: string;
  if (p.kind === 'item') {
    id = await newItem(name);
    const rows = p.allergens.filter(([, kind]) => kind === 'contains' || kind === 'may_contain').map(([allergen_id, kind]) => ({ item_id: id, allergen_id, kind }));
    if (rows.length) ok(await supabase.from('item_allergens').insert(rows));
  } else if (p.kind === 'component') {
    if (!p.parts.length) return { error: 'Add what goes in it.' };
    id = ok(await supabase.from('components').insert({ restaurant_id: restaurant.id, name }).select('id').single()).id;
    for (const part of p.parts) {
      const at = part.indexOf(':');
      const [kind, ref] = [part.slice(0, at), part.slice(at + 1)];
      // A sub-ingredient typed here that doesn't exist yet: created bare, so it reads "Not verified" until tagged.
      const item = kind === 'new' ? await newItem(ref.trim()) : kind === 'item' ? ref : null;
      ok(await supabase.from('component_parts').insert({ component_id: id, item_id: item, child_component_id: kind === 'component' ? ref : null }));
    }
  } else throw new Error('bad kind');

  if (p.sign) {
    // Signed after every write above, so the sign-off is not older than the facts it covers.
    const table = p.kind === 'item' ? 'items' : 'components';
    const { facts_changed_at } = ok(await supabase.from(table).select('facts_changed_at').eq('id', id).single());
    ok(await supabase.from('signoffs').insert({ restaurant_id: restaurant.id, target_type: p.kind, target_id: id, seen_facts_at: facts_changed_at }));
  }
  await attachPart(supabase, p.parent, p.kind === 'item' ? { item: id } : { component: id });
}

export async function removeDishPart(f: FormData) {
  const { supabase } = await getEditor();
  ok(await supabase.from('dish_parts').delete().eq('id', str(f, 'id')));
  done();
}

/** Which shared stations a dish uses. Saving, even with none ticked, counts as answering the question. */
export async function saveDishStations(f: FormData) {
  const { supabase } = await getEditor();
  const dishId = str(f, 'dish_id');
  const picked = new Map(f.getAll('station').map((id) => [String(id), f.get(`separate:${id}`) === 'on']));
  const current = ok(await supabase.from('dish_stations').select('station_id, separate').eq('dish_id', dishId)) ?? [];
  // Only touch rows that changed: every write moves the dish's facts and voids its sign-off.
  const gone = current.filter((r) => !picked.has(r.station_id)).map((r) => r.station_id);
  if (gone.length) ok(await supabase.from('dish_stations').delete().eq('dish_id', dishId).in('station_id', gone));
  const changed = [...picked].filter(([id, sep]) => current.find((r) => r.station_id === id)?.separate !== sep);
  if (changed.length) ok(await supabase.from('dish_stations').upsert(changed.map(([station_id, separate]) => ({ dish_id: dishId, station_id, separate }))));
  ok(await supabase.from('dishes').update({ stations_answered: true }).eq('id', dishId));
  done();
}

// ---------- stations ----------

export async function addStation(f: FormData) {
  const { supabase, restaurant } = await getEditor();
  ok(await supabase.from('stations').insert({ restaurant_id: restaurant.id, name: str(f, 'name') }));
  done();
}

export async function updateStation(f: FormData) {
  const { supabase } = await getEditor();
  const free = f.get('allergen_free') === 'on';
  // An allergen-free station has nothing cooked there off the menu by definition.
  ok(await supabase.from('stations').update({
    name: str(f, 'name'), allergen_free: free, allergen_ids: free ? [] : f.getAll('allergen').map(String),
  }).eq('id', str(f, 'id')));
  done();
}

export async function deleteStation(f: FormData) {
  const { supabase } = await getEditor();
  ok(await supabase.from('stations').delete().eq('id', str(f, 'id')));
  done();
}

// ---------- settings ----------

export async function updateRestaurant(f: FormData) {
  const { supabase, restaurant } = await getEditor();
  ok(await supabase.from('restaurants')
    .update({ name: str(f, 'name'), recheck_days: Number(str(f, 'recheck_days')) })
    .eq('id', restaurant.id));
  done();
}

export async function updateBranding(f: FormData) {
  const { supabase, restaurant } = await getEditor();
  // Only files this restaurant uploaded to the public logos store; anything else would let a page load arbitrary URLs.
  const prefix = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/logos/${restaurant.id}/`;
  const logo = (k: string) => {
    const v = str(f, k);
    if (v && !v.startsWith(prefix)) throw new Error('That logo was not uploaded here.');
    return v || null;
  };
  ok(await supabase.from('restaurants').update({
    logo_light: logo('logo_light'), logo_dark: logo('logo_dark'), accent: opt(f, 'accent'), accent2: opt(f, 'accent2'),
  }).eq('id', restaurant.id));
  done();
  revalidatePath(`/r/${restaurant.slug}`);
}

export async function addAllergen(f: FormData) {
  const { supabase, restaurant } = await getEditor();
  const name = str(f, 'name');
  const typed = str(f, 'keywords').split(/[,\n]/).map((k) => k.trim().toLowerCase()).filter(Boolean);
  ok(await supabase.from('allergens').insert({
    restaurant_id: restaurant.id,
    name,
    keywords: typed.length ? typed : defaultKeywords(name),
    sort: 100,
  }));
  done();
}

export async function updateAllergenKeywords(f: FormData) {
  const { supabase } = await getEditor();
  const keywords = str(f, 'keywords').split(/[,\n]/).map((k) => k.trim().toLowerCase()).filter(Boolean);
  ok(await supabase.from('allergens').update({ keywords }).eq('id', str(f, 'id')));
  done();
}

export async function setMemberRole(f: FormData) {
  const { supabase, restaurant } = await getCtx();
  const userId = str(f, 'user_id');
  if (str(f, 'role') === 'remove') {
    ok(await supabase.from('members').delete().eq('restaurant_id', restaurant.id).eq('user_id', userId));
  } else {
    ok(await supabase.from('members').update({ role: str(f, 'role') }).eq('restaurant_id', restaurant.id).eq('user_id', userId));
  }
  done();
}
