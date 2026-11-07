// Derives a dish's state for a guest's selected allergens from the menu snapshot.
// Facts flow up: item allergens -> components -> dishes. Sign-offs live where the fact lives,
// so a re-signed component fixes every dish that uses it with no dish re-sign.

export type Snapshot = {
  generatedAt: string;
  restaurant: { id: string; name: string; slug: string; recheckDays: number;
    logoLight?: string | null; logoDark?: string | null; accent?: string | null; accent2?: string | null };
  allergens: { id: string; name: string; createdAt: string }[];
  /** allergenIds: what a station handles beyond the menu dishes cooked there (specials, staff meals). */
  stations: { id: string; name: string; allergenIds: string[] }[];
  items: { id: string; name: string; factsChangedAt: string; allergens: { allergenId: string; kind: 'contains' | 'may_contain' }[] }[];
  components: { id: string; name: string; factsChangedAt: string; parts: { itemId: string | null; componentId: string | null }[] }[];
  dishes: {
    id: string; name: string; section: string; description: string | null; price: string | null; active: boolean;
    factsChangedAt: string;
    parts: { itemId: string | null; componentId: string | null; removable: boolean; removalNote: string | null }[];
    /** False until someone answers which shared stations it uses; until then it can't be shown as safe. */
    stationsAnswered: boolean;
    /** separate: the kitchen can cook it apart on request (fresh oil, clean pan). */
    stations: { stationId: string; separate: boolean }[];
  }[];
  signoffs: { targetId: string; signerName: string; signedAt: string; expiresAt: string }[];
};
export type Dish = Snapshot['dishes'][number];

export type State = 'red' | 'yellow' | 'shared' | 'safe' | 'unverified';
export type Result = {
  state: State;
  /** "Order without" instructions for yellow. */
  removals: string[];
  /** Which selected allergens put the dish in its state, by name. */
  because: string[];
  /** Yellow/shared: no clean cross-contact answer, or a "may contain" part. */
  sharedKitchen?: boolean;
  /** Shared: the stations that handle the allergen, when that is the reason. */
  sharedAt?: string[];
  attestedBy?: string;
  attestedAt?: string;
};

type Index = {
  items: Map<string, Snapshot['items'][number]>;
  components: Map<string, Snapshot['components'][number]>;
  signoffs: Map<string, Snapshot['signoffs'][number]>;
  names: Map<string, string>;
  added: Map<string, string>;
  newestAllergen: string;
  maxAgeMs: number;
  stationNames: Map<string, string>;
  /** station -> allergen -> ids of the menu dishes, or 'listed' for hand-listed, that bring it there. */
  exposure: Map<string, Map<string, Set<string>>>;
};

export function indexSnapshot(s: Snapshot): Index {
  return {
    items: new Map(s.items.map((i) => [i.id, i])),
    components: new Map(s.components.map((c) => [c.id, c])),
    signoffs: new Map(s.signoffs.map((x) => [x.targetId, x])),
    names: new Map(s.allergens.map((a) => [a.id, a.name])),
    added: new Map(s.allergens.map((a) => [a.id, a.createdAt])),
    newestAllergen: s.allergens.reduce((m, a) => (a.createdAt > m ? a.createdAt : m), ''),
    maxAgeMs: s.restaurant.recheckDays * 86_400_000,
    stationNames: new Map(s.stations.map((x) => [x.id, x.name])),
    exposure: exposure(s),
  };
}

/** Items under a component, through nested components. */
function itemsUnder(s: Snapshot, componentId: string, seen = new Set<string>()): string[] {
  const c = s.components.find((x) => x.id === componentId);
  if (!c || seen.has(componentId)) return [];
  seen.add(componentId);
  return c.parts.flatMap((p) => (p.itemId ? [p.itemId] : p.componentId ? itemsUnder(s, p.componentId, seen) : []));
}

// Every part counts, removable ones too: over-flagging a station is the safe direction.
function exposure(s: Snapshot) {
  const out = new Map(s.stations.map((st) => [st.id, new Map(st.allergenIds.map((a) => [a, new Set(['listed'])]))]));
  const items = new Map(s.items.map((i) => [i.id, i]));
  for (const d of s.dishes.filter((x) => x.active)) {
    const allergens = d.parts
      .flatMap((p) => (p.itemId ? [p.itemId] : itemsUnder(s, p.componentId!)))
      .flatMap((id) => items.get(id)?.allergens.map((a) => a.allergenId) ?? []);
    for (const { stationId } of d.stations) {
      const st = out.get(stationId);
      if (!st) continue;
      for (const a of allergens) st.set(a, (st.get(a) ?? new Set()).add(d.id));
    }
  }
  return out;
}

/** Whichever comes first: the expiry stamped at signing, or the restaurant's current (possibly shorter) window. */
const expiry = (ix: Index, s: { signedAt: string; expiresAt: string }) =>
  Math.min(Date.parse(s.expiresAt), Date.parse(s.signedAt) + ix.maxAgeMs);

/** A sign-off counts if it is newer than the facts it vouches for (and than the allergen, when one is given) and unexpired. */
export function signoffValid(ix: Index, id: string, factsChangedAt: string, now = Date.now(), allergenId?: string) {
  const s = ix.signoffs.get(id);
  if (!s) return false;
  const at = Date.parse(s.signedAt);
  const since = allergenId ? ix.added.get(allergenId) : undefined;
  return at >= Date.parse(factsChangedAt) && (!since || at >= Date.parse(since)) && now < expiry(ix, s);
}

/** Items under a component, plus whether every item and component on the way is validly signed off. */
function walk(ix: Index, componentId: string, now: number, allergenId: string, seen = new Set<string>()): { items: string[]; verified: boolean } {
  const c = ix.components.get(componentId);
  if (!c || seen.has(componentId)) return { items: [], verified: false };
  seen.add(componentId);
  let verified = signoffValid(ix, c.id, c.factsChangedAt, now, allergenId);
  const items: string[] = [];
  for (const p of c.parts) {
    if (p.itemId) items.push(p.itemId);
    else if (p.componentId) {
      const sub = walk(ix, p.componentId, now, allergenId, seen);
      items.push(...sub.items);
      verified &&= sub.verified;
    }
  }
  return { items, verified };
}

const SEVERITY: State[] = ['red', 'unverified', 'yellow', 'shared', 'safe'];

function forAllergen(ix: Index, dish: Dish, allergenId: string, now: number): Result {
  let verified = signoffValid(ix, dish.id, dish.factsChangedAt, now, allergenId);
  let fixed = false;
  let may = false;
  const removals: string[] = [];

  for (const part of dish.parts) {
    const { items, verified: v } = part.componentId
      ? walk(ix, part.componentId, now, allergenId)
      : { items: [part.itemId!], verified: true };
    verified &&= v;
    let contains = false;
    for (const id of items) {
      const item = ix.items.get(id);
      if (!item) { verified = false; continue; }
      verified &&= signoffValid(ix, item.id, item.factsChangedAt, now, allergenId);
      const hit = item.allergens.find((a) => a.allergenId === allergenId);
      if (hit?.kind === 'contains') contains = true;
      if (hit?.kind === 'may_contain') may = true;
    }
    if (!contains) continue;
    if (part.removable) {
      const name = part.componentId ? ix.components.get(part.componentId)?.name : ix.items.get(part.itemId!)?.name;
      removals.push(part.removalNote?.trim() || `Ask for it without the ${(name ?? 'this part').toLowerCase()}`);
    } else fixed = true;
  }

  const name = ix.names.get(allergenId) ?? 'unknown allergen';
  // A known "contains" is shown even when unsigned: red is the conservative answer.
  if (fixed) return { state: 'red', removals: [], because: [name] };
  if (!verified) return { state: 'unverified', removals: [], because: [name] };
  // A station is shared for this allergen when anything other than this dish brings it there.
  const shared = dish.stations.filter(({ stationId }) =>
    [...(ix.exposure.get(stationId)?.get(allergenId) ?? [])].some((source) => source !== dish.id));
  const stationName = (id: string) => ix.stationNames.get(id) ?? 'shared station';
  for (const st of shared.filter((x) => x.separate)) removals.push(`Ask for it cooked separately from the shared ${stationName(st.stationId).toLowerCase()}`);
  const sharedAt = shared.filter((x) => !x.separate).map((x) => stationName(x.stationId));
  const clean = !may && dish.stationsAnswered && !sharedAt.length;
  const why = sharedAt.length && !may ? { sharedAt } : {};
  if (removals.length) return { state: 'yellow', removals, because: [name], ...(clean ? {} : { sharedKitchen: true, ...why }) };
  if (!clean) return { state: 'shared', removals: [], because: [name], ...why };
  const s = ix.signoffs.get(dish.id)!;
  return { state: 'safe', removals: [], because: [], attestedBy: s.signerName, attestedAt: s.signedAt };
}

/** Worst state across the selected allergens wins; yellow removals are combined. */
export function dishStatus(ix: Index, dish: Dish, allergenIds: string[], now = Date.now()): Result {
  if (!allergenIds.length) return { state: 'safe', removals: [], because: [] };
  const results = allergenIds.map((a) => forAllergen(ix, dish, a, now));
  const worst = SEVERITY.find((s) => results.some((r) => r.state === s))!;
  const same = results.filter((r) => r.state === worst);
  return {
    state: worst,
    removals: [...new Set(results.flatMap((r) => r.removals))],
    because: [...new Set(same.flatMap((r) => r.because))],
    sharedKitchen: results.some((r) => r.state === 'shared' || r.sharedKitchen) || undefined,
    sharedAt: [...new Set(same.flatMap((r) => r.sharedAt ?? []))],
    attestedBy: same[0].attestedBy,
    attestedAt: same[0].attestedAt,
  };
}

/** Whole days until a sign-off made at `signedAt` expires. */
export const daysLeft = (ix: Index, s: { signedAt: string; expiresAt: string }, now = Date.now()) =>
  Math.ceil((expiry(ix, s) - now) / 86_400_000);

/** Everything whose sign-off is missing, stale, or expired — the "due for recheck" list. */
export function dueForRecheck(s: Snapshot, now = Date.now()) {
  const ix = indexSnapshot(s);
  const due: { type: 'item' | 'component' | 'dish'; id: string; name: string; factsChangedAt: string; reason: 'never' | 'changed' | 'allergen' | 'expired' }[] = [];
  const check = (type: 'item' | 'component' | 'dish', id: string, name: string, changed: string) => {
    const so = ix.signoffs.get(id);
    const row = { type, id, name, factsChangedAt: changed };
    if (!so) due.push({ ...row, reason: 'never' });
    else if (Date.parse(so.signedAt) < Date.parse(changed)) due.push({ ...row, reason: 'changed' });
    else if (ix.newestAllergen && Date.parse(so.signedAt) < Date.parse(ix.newestAllergen)) due.push({ ...row, reason: 'allergen' });
    else if (now >= expiry(ix, so)) due.push({ ...row, reason: 'expired' });
  };
  s.items.forEach((i) => check('item', i.id, i.name, i.factsChangedAt));
  s.components.forEach((c) => check('component', c.id, c.name, c.factsChangedAt));
  s.dishes.forEach((d) => check('dish', d.id, d.name, d.factsChangedAt));
  return due;
}

const COURSES = ['breakfast', 'brunch', 'starters', 'appetizers', 'apps', 'small plates', 'soups', 'salads', 'mains', 'entrees', 'sides', 'kids', 'dessert', 'desserts', 'drinks'];
const course = (s: string) => { const i = COURSES.indexOf(s.trim().toLowerCase()); return i < 0 ? COURSES.length : i; };
/** Menu sections in the usual course order, then anything else A to Z. */
export const byCourse = (a: string, b: string) => course(a) - course(b) || a.localeCompare(b);
