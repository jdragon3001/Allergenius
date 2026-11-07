import Link from 'next/link';
import { SignOffButton } from '@/components/sign-off-button';
import { getCtx } from '@/lib/session';
import { adminSnapshot } from '@/lib/snapshot';
import { dueForRecheck } from '@/lib/status';

const REASON = { never: 'Never signed off', changed: 'Changed since sign-off', allergen: 'Signed before a newer allergen was added', expired: 'Recheck date passed' };
const PATH = { item: 'items', component: 'components', dish: 'dishes' };
const WHAT = { item: 'Ingredient', component: 'Component', dish: 'Dish' };

export default async function Due() {
  const ctx = await getCtx();
  const due = dueForRecheck(await adminSnapshot(ctx));
  return (
    <div className="space-y-4">
      <h1 className="h1">Due for recheck</h1>
      <p className="hint">
        Dishes that rely on anything here show guests &quot;Not verified&quot; instead of safe. Open each one, check it against what is in
        the kitchen today, then confirm. Ingredients first: one component sign-off covers every dish that uses it.
      </p>
      {due.length === 0 && <p className="card">Everything is signed off and current.</p>}
      {due.length > 0 && <ul className="card divide-y divide-line overflow-hidden p-0">
        {due.map((d) => (
          <li key={d.id} className="relative flex flex-wrap items-center justify-between gap-2 px-5 py-4 transition-colors hover:bg-subtle">
            <span className="flex flex-wrap items-baseline gap-x-3">
              <span className="w-20 text-sm text-muted">{WHAT[d.type]}</span>
              <Link className="font-medium after:absolute after:inset-0" href={`/admin/${PATH[d.type]}/${d.id}`}>{d.name}</Link>
              <span className="hint">{REASON[d.reason]}</span>
            </span>
            {ctx.canEdit && (d.reason === 'expired' || d.reason === 'allergen') && (
              <span className="relative z-10"><SignOffButton type={d.type} id={d.id} seen={d.factsChangedAt} primary={false} label="Still correct, confirm" /></span>
            )}
            {!(ctx.canEdit && (d.reason === 'expired' || d.reason === 'allergen')) && <span className="text-muted" aria-hidden>›</span>}
          </li>
        ))}
      </ul>}
    </div>
  );
}
