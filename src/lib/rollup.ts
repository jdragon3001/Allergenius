import type { Snapshot } from './status';

/** Allergens a component carries, through nested components. Display only; dish state comes from status.ts. */
export function componentAllergens(snap: Snapshot, componentId: string, seen = new Set<string>()) {
  const out = new Map<string, 'contains' | 'may_contain'>();
  const c = snap.components.find((x) => x.id === componentId);
  if (!c || seen.has(componentId)) return out;
  seen.add(componentId);
  const add = (id: string, kind: 'contains' | 'may_contain') => { if (out.get(id) !== 'contains') out.set(id, kind); };
  for (const p of c.parts) {
    if (p.itemId) snap.items.find((i) => i.id === p.itemId)?.allergens.forEach((a) => add(a.allergenId, a.kind));
    else if (p.componentId) componentAllergens(snap, p.componentId, seen).forEach((k, id) => add(id, k));
  }
  return out;
}
