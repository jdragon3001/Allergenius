import Link from 'next/link';
import { addStation, deleteStation, updateStation } from '@/app/actions';
import { getCtx } from '@/lib/session';
import { adminSnapshot } from '@/lib/snapshot';
import { indexSnapshot } from '@/lib/status';

export default async function Stations() {
  const ctx = await getCtx();
  const [snap, { data: flags }] = await Promise.all([
    adminSnapshot(ctx),
    ctx.supabase.from('stations').select('id, allergen_free').eq('restaurant_id', ctx.restaurant.id),
  ]);
  const ix = indexSnapshot(snap);
  const dishName = new Map(snap.dishes.map((d) => [d.id, d.name]));
  const free = new Set((flags ?? []).filter((f) => f.allergen_free).map((f) => f.id));
  const edit = ctx.canEdit;

  return (
    <div className="space-y-4">
      <h1 className="h1">Stations</h1>
      <p className="hint max-w-2xl">
        Anything dishes share that can carry an allergen from one to the next: fryer oil, a griddle, a pasta water pot.
        Dishes tick the stations they use, and each station picks up the allergens of every menu dish cooked there.
      </p>

      {snap.stations.map((st) => {
        const exposure = ix.exposure.get(st.id) ?? new Map<string, Set<string>>();
        const handles = snap.allergens.flatMap((a) => {
          const dishes = [...(exposure.get(a.id) ?? [])].filter((x) => x !== 'listed').map((x) => dishName.get(x)!);
          return dishes.length || st.allergenIds.includes(a.id) ? [{ ...a, dishes }] : [];
        });
        const users = snap.dishes.filter((d) => d.active && d.stations.some((x) => x.stationId === st.id));
        const isFree = free.has(st.id);
        return (
          <form key={st.id} action={updateStation} className="card space-y-5">
            <input type="hidden" name="id" value={st.id} />
            <div className="flex items-center gap-3">
              <input className="-mx-2 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 py-1 text-lg font-semibold outline-none hover:border-line focus:border-brand"
                name="name" defaultValue={st.name} required disabled={!edit} aria-label="Station name" />
              {isFree && <span className="pill bg-ok-soft text-ok-ink">Allergen-free</span>}
            </div>

            <div>
              <p className="text-sm text-muted">{users.length
                ? <>Used by {users.map((d, i) => <span key={d.id}>{i > 0 && ', '}<Link className="link" href={`/admin/dishes/${d.id}`}>{d.name}</Link></span>)}</>
                : 'No dishes use it yet.'}</p>
              {isFree && handles.length > 0 && (
                <p className="mt-2 text-sm text-danger-ink" role="alert">
                  Marked allergen-free, but {handles.map((a) => a.name).join(', ')} come{handles.length === 1 ? 's' : ''} through it. Guests are told it&apos;s shared for those.
                </p>
              )}
            </div>

            <label className="flex items-start gap-3 border-t border-line pt-4 text-sm">
              <input type="checkbox" className="mt-0.5" name="allergen_free" defaultChecked={isFree} disabled={!edit} />
              <span><span className="font-medium">Allergen-free station</span>
                <span className="block text-muted">Nothing with allergens is cooked here, like a second fryer used only for fries.</span></span>
            </label>

            <fieldset>
              <legend className="mb-2 text-sm font-medium">Allergens that go through it</legend>
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {snap.allergens.map((a) => {
                  const dishes = [...(exposure.get(a.id) ?? [])].filter((x) => x !== 'listed').map((x) => dishName.get(x)!);
                  const auto = dishes.length > 0;
                  return (
                    <li key={a.id}>
                      <label title={auto ? `From ${dishes.join(', ')}` : undefined}
                        className={`flex h-10 items-center gap-2.5 rounded-md border px-3 text-sm ${auto ? (isFree ? 'border-danger-line bg-danger-soft' : 'border-warn-line bg-warn-soft') : 'border-line hover:bg-subtle'} ${edit && !auto ? 'cursor-pointer' : ''}`}>
                        {auto
                          ? <input type="checkbox" checked readOnly disabled aria-describedby={`src-${st.id}-${a.id}`} />
                          : <input type="checkbox" name="allergen" value={a.id} defaultChecked={st.allergenIds.includes(a.id)} disabled={!edit || isFree} />}
                        <span>{a.name}</span>
                        {auto && <span id={`src-${st.id}-${a.id}`} className={`ml-auto truncate text-xs ${isFree ? 'text-danger-ink' : 'text-warn-ink'}`}>{dishes.length === 1 ? dishes[0] : `${dishes.length} dishes`}</span>}
                      </label>
                    </li>
                  );
                })}
              </ul>
              <p className="hint mt-2">Shaded ones come from menu dishes cooked here. Tick anything else that goes through it, like specials or staff meals.</p>
            </fieldset>

            {edit && (
              <div className="flex items-center justify-between">
                <button className="btn">Save</button>
                <button formAction={deleteStation} formNoValidate className="text-sm text-danger-ink hover:underline">Delete station</button>
              </div>
            )}
          </form>
        );
      })}

      {edit && (
        <form action={addStation} className="card flex flex-wrap gap-2">
          <input className="input flex-1" name="name" required placeholder="Pasta water" aria-label="New station name" />
          <button className="btn-primary">Add station</button>
        </form>
      )}
    </div>
  );
}
