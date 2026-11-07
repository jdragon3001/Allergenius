import Link from 'next/link';
import { createComponent } from '@/app/actions';
import { AllergenTags } from '@/components/allergen-tags';
import { getCtx } from '@/lib/session';
import { adminSnapshot } from '@/lib/snapshot';
import { componentAllergens } from '@/lib/rollup';
import { indexSnapshot, signoffValid } from '@/lib/status';

export default async function Components() {
  const ctx = await getCtx();
  const snap = await adminSnapshot(ctx);
  const ix = indexSnapshot(snap);
  return (
    <div className="space-y-4">
      <h1 className="h1">Components</h1>
      <p className="hint">Anything made here from several ingredients: sauces, dressings, doughs. Fix one here and every dish that uses it updates.</p>
      {ctx.canEdit && (
        <form action={createComponent} className="card flex flex-wrap gap-2">
          <input className="input flex-1" name="name" required placeholder="House aioli" aria-label="New component name" />
          <button className="btn-primary">Add component</button>
        </form>
      )}
      <ul className="card divide-y divide-line p-0">
        {[...snap.components].sort((a, b) => a.name.localeCompare(b.name)).map((c) => (
          <li key={c.id}>
            <Link href={`/admin/components/${c.id}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-subtle">
              <span className="font-medium">{c.name}</span>
              <span className="flex flex-wrap items-center gap-2">
                <AllergenTags snap={snap} tags={componentAllergens(snap, c.id)} />
                {!signoffValid(ix, c.id, c.factsChangedAt) && <span className="pill bg-warn-soft text-warn-ink">needs sign-off</span>}
              </span>
            </Link>
          </li>
        ))}
        {snap.components.length === 0 && <li className="hint px-4 py-3">No components yet.</li>}
      </ul>
    </div>
  );
}
