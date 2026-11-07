import Link from 'next/link';
import { createDish } from '@/app/actions';
import { STATE_STYLE } from '@/components/ui';
import { getCtx } from '@/lib/session';
import { adminSnapshot } from '@/lib/snapshot';
import { byCourse, dishStatus, indexSnapshot, type State } from '@/lib/status';

/** One short line per dish: what it contains, what can come off, and counts for the rest. */
function DishTags({ states }: { states: { name: string; state: State }[] }) {
  const names = (st: State) => states.filter((s) => s.state === st).map((s) => s.name);
  const count = (st: State) => names(st).length;
  const tag = (st: State, text: string) => <span className={`pill font-normal ${STATE_STYLE[st]}`}>{text}</span>;
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {count('red') > 0 && tag('red', `Contains ${names('red').join(', ')}`)}
      {count('yellow') > 0 && tag('yellow', `Can be made without ${names('yellow').join(', ')}`)}
      {count('shared') > 0 && tag('shared', `${count('shared')} shared`)}
      {count('unverified') > 0 && tag('unverified', 'Not verified')}
      {count('safe') > 0 && tag('safe', `${count('safe')} safe`)}
    </span>
  );
}

export default async function Dishes() {
  const ctx = await getCtx();
  const snap = await adminSnapshot(ctx);
  const ix = indexSnapshot(snap);
  const sections = [...new Set(snap.dishes.map((d) => d.section))].sort(byCourse);
  return (
    <div className="space-y-4">
      <h1 className="h1">Dishes</h1>
      {ctx.canEdit && (
        <form action={createDish} className="card flex flex-wrap gap-2">
          <input className="input flex-1" name="name" required placeholder="Mexican street corn" aria-label="Dish name" />
          <input className="input sm:w-48" name="section" placeholder="Section (Apps)" aria-label="Section" list="sections" />
          <datalist id="sections">{sections.map((s) => <option key={s} value={s} />)}</datalist>
          <button className="btn-primary">Add dish</button>
        </form>
      )}
      {sections.map((section) => (
        <section key={section} className="space-y-2 pt-2">
          <h2 className="h2">{section}</h2>
          <ul className="card divide-y divide-line overflow-hidden p-0">
            {snap.dishes.filter((d) => d.section === section).map((d) => (
              <li key={d.id}>
                <Link href={`/admin/dishes/${d.id}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-subtle">
                  <span className="font-medium">{d.name} {!d.active && <span className="pill ml-1.5 bg-subtle text-muted">draft</span>}</span>
                  <DishTags states={snap.allergens.map((a) => ({ name: a.name, state: dishStatus(ix, d, [a.id]).state }))} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {snap.dishes.length === 0 && <p className="card hint">No dishes yet.</p>}
    </div>
  );
}
