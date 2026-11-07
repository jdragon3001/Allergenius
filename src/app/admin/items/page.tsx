import Link from 'next/link';
import { getCtx } from '@/lib/session';
import { adminSnapshot } from '@/lib/snapshot';
import { indexSnapshot, signoffValid } from '@/lib/status';

export default async function Items() {
  const ctx = await getCtx();
  const snap = await adminSnapshot(ctx);
  const ix = indexSnapshot(snap);
  const names = new Map(snap.allergens.map((a) => [a.id, a.name]));
  const items = [...snap.items].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="h1">Ingredients</h1>
        {ctx.canEdit && <Link className="btn-primary" href="/admin/items/new">Add</Link>}
      </div>
      {items.length === 0 && <p className="card hint">Nothing yet. Start by scanning what&apos;s in your walk-in.</p>}
      <ul className="card divide-y divide-line p-0">
        {items.map((i) => {
          const ok = signoffValid(ix, i.id, i.factsChangedAt);
          return (
            <li key={i.id}>
              <Link href={`/admin/items/${i.id}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-subtle">
                <span className="font-medium">{i.name}</span>
                <span className="flex flex-wrap items-center gap-2 text-sm">
                  {i.allergens.map((a) => (
                    <span key={a.allergenId} className={`rounded px-2 py-0.5 ${a.kind === 'contains' ? 'bg-danger-soft text-danger-ink' : 'bg-info-soft text-info-ink'}`}>
                      {a.kind === 'may_contain' ? 'may contain ' : ''}{names.get(a.allergenId)}
                    </span>
                  ))}
                  {!ok && <span className="pill bg-warn-soft text-warn-ink">needs sign-off</span>}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
