import Link from 'next/link';
import { notFound } from 'next/navigation';
import { deleteRow, removeDishPart, saveDishStations, updateDish, updateDishPart } from '@/app/actions';
import { AllergenTags } from '@/components/allergen-tags';
import { PartPicker } from '@/components/part-picker';
import { AutoSubmitCheckbox } from '@/components/auto-submit-checkbox';
import { GuestPreview, RemoveButton, SignOffBox } from '@/components/ui';
import { componentAllergens } from '@/lib/rollup';
import { getCtx } from '@/lib/session';
import { adminSnapshot } from '@/lib/snapshot';
import { dishStatus, indexSnapshot } from '@/lib/status';

export default async function DishPage({ params }: PageProps<'/admin/dishes/[id]'>) {
  const { id } = await params;
  const ctx = await getCtx();
  const [snap, { data: parts }] = await Promise.all([
    adminSnapshot(ctx),
    ctx.supabase.from('dish_parts').select('id, item_id, component_id, removable, removal_note').eq('dish_id', id),
  ]);
  const d = snap.dishes.find((x) => x.id === id);
  if (!d) notFound();
  const ix = indexSnapshot(snap);
  const edit = ctx.canEdit;

  return (
    <div className="space-y-5">
      <h1 className="h1">{d.name}</h1>
      <SignOffBox snapshot={snap} type="dish" id={id} factsChangedAt={d.factsChangedAt} canEdit={edit && d.parts.length > 0}
        what="the parts and stations are correct" />
      {d.parts.length === 0 && <p className="hint">Add what goes in the dish before signing off.</p>}

      {edit && (
        <form key={JSON.stringify([d.name, d.section, d.price, d.description, d.active])} action={updateDish} className="card grid gap-4 sm:grid-cols-[1fr_12rem_8rem]">
          <input type="hidden" name="id" value={id} />
          <p className="h2 sm:col-span-3">Menu details</p>
          <div><label className="label" htmlFor="name">Name</label><input className="input" id="name" name="name" defaultValue={d.name} required /></div>
          <div><label className="label" htmlFor="section">Section</label><input className="input" id="section" name="section" defaultValue={d.section} /></div>
          <div><label className="label" htmlFor="price">Price</label><input className="input" id="price" name="price" defaultValue={d.price ?? ''} /></div>
          <div className="sm:col-span-3"><label className="label" htmlFor="description">Description</label><input className="input" id="description" name="description" defaultValue={d.description ?? ''} /></div>
          <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-3">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={d.active} /> On the menu (guests can see it)</label>
            <button className="btn">Save details</button>
          </div>
        </form>
      )}

      <div className="card space-y-3">
        <p className="h2">What goes in it</p>
        <ul className="divide-y divide-line">
          {(parts ?? []).map((p) => {
            const item = snap.items.find((i) => i.id === p.item_id);
            const comp = snap.components.find((c) => c.id === p.component_id);
            const name = item?.name ?? comp?.name;
            const inside = comp?.parts.map((x) => (x.itemId ? snap.items.find((i) => i.id === x.itemId)?.name : snap.components.find((c) => c.id === x.componentId)?.name)).filter(Boolean);
            return (
              <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 py-2.5">
                <span className="w-full min-w-0 sm:w-auto sm:flex-1">
                  <Link className="link font-medium" href={item ? `/admin/items/${item.id}` : `/admin/components/${comp?.id}`}>{name}</Link>
                  {inside && inside.length > 0 && <span className="mt-0.5 block text-sm text-muted">{inside.join(', ')}</span>}
                </span>
                {item ? <AllergenTags snap={snap} tags={item.allergens} /> : comp && <AllergenTags snap={snap} tags={componentAllergens(snap, comp.id)} />}
                {edit && (<>
                  <form key={String(p.removable)} action={updateDishPart} className="ml-auto sm:ml-0">
                    <input type="hidden" name="id" value={p.id} />
                    <AutoSubmitCheckbox name="removable" defaultChecked={p.removable} label="Can be left off" />
                  </form>
                  <RemoveButton action={removeDishPart} id={p.id} name={name} />
                </>)}
              </li>
            );
          })}
          {!parts?.length && <li className="hint py-2">Nothing yet. Search below to add the first ingredient.</li>}
        </ul>
        {edit && (
          <div className="border-t border-line pt-3">
            <PartPicker parent={`dish:${id}`} allergens={snap.allergens} options={[
              ...snap.items.map((i) => ({ kind: 'item' as const, id: i.id, name: i.name })),
              ...snap.components.map((c) => ({ kind: 'component' as const, id: c.id, name: c.name })),
            ]} />
          </div>
        )}
      </div>

      {/* Forms here are keyed on their saved values: React resets a form after its action, and without a remount
          the fields snap back to the values from before the save. */}
      <form key={JSON.stringify([d.stationsAnswered, d.stations])} action={saveDishStations} className="card space-y-3">
        <input type="hidden" name="dish_id" value={id} />
        <div>
          <p className="h2">Shared stations</p>
          <p className="hint">
            Tick each shared station this dish is cooked at. It picks up whatever else goes through that station.
            Set stations up on the <Link className="link" href="/admin/stations">Stations</Link> page.
          </p>
        </div>
        {!d.stationsAnswered && <p className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn-ink">Not answered yet, so guests see &quot;prepared in a shared kitchen&quot;. Save once, even with nothing ticked.</p>}
        <ul className="divide-y divide-line">
          {snap.stations.map((st) => {
            const on = d.stations.find((x) => x.stationId === st.id);
            const handles = snap.allergens.filter((a) => [...(ix.exposure.get(st.id)?.get(a.id) ?? [])].some((src) => src !== id)).map((a) => a.name);
            return (
              <li key={st.id} className="group flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3">
                <label className="flex items-center gap-3">
                  <input type="checkbox" name="station" value={st.id} defaultChecked={!!on} disabled={!edit} />
                  <span><span className="font-medium">{st.name}</span>
                    <span className="block text-sm text-muted">{handles.length ? `Also handles ${handles.join(', ')}` : 'Nothing else with allergens goes through it'}</span></span>
                </label>
                <label className="hidden items-center gap-2 pl-7 text-sm text-muted group-has-[[name=station]:checked]:flex sm:pl-0">
                  <input type="checkbox" name={`separate:${st.id}`} defaultChecked={!!on?.separate} disabled={!edit} /> Can be cooked separately on request
                </label>
              </li>
            );
          })}
        </ul>
        {snap.stations.length === 0 && <p className="hint">No stations set up.</p>}
        {edit && <button className="btn">Save stations</button>}
      </form>

      <div className="card space-y-1">
        <p className="h2">What guests will see</p>
        <GuestPreview rows={snap.allergens.map((a) => {
          const r = dishStatus(ix, d, [a.id]);
          return { name: a.name, state: r.state, note: r.removals.join('; ') || r.sharedAt?.join(', ') || undefined };
        })} />
      </div>

      {edit && (
        <form action={deleteRow}>
          <input type="hidden" name="table" value="dishes" /><input type="hidden" name="id" value={id} />
          <button className="btn-danger">Delete dish</button>
        </form>
      )}
    </div>
  );
}
