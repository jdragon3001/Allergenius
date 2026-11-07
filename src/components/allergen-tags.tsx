import type { Snapshot } from '@/lib/status';

export function AllergenTags({ snap, tags }: { snap: Snapshot; tags: Map<string, 'contains' | 'may_contain'> | { allergenId: string; kind: 'contains' | 'may_contain' }[] }) {
  const list = tags instanceof Map ? [...tags].map(([allergenId, kind]) => ({ allergenId, kind })) : tags;
  const names = new Map(snap.allergens.map((a) => [a.id, a.name]));
  if (!list.length) return null;
  return (
    <span className="flex flex-wrap gap-1 text-sm">
      {list.map((a) => (
        <span key={a.allergenId} className={`rounded px-2 py-0.5 ${a.kind === 'contains' ? 'bg-danger-soft text-danger-ink' : 'bg-info-soft text-info-ink'}`}>
          {a.kind === 'may_contain' ? 'may contain ' : ''}{names.get(a.allergenId)}
        </span>
      ))}
    </span>
  );
}
