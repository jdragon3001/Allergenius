import Link from 'next/link';
import { notFound } from 'next/navigation';
import { deleteRow, removeComponentPart, renameComponent } from '@/app/actions';
import { AllergenTags } from '@/components/allergen-tags';
import { PartPicker } from '@/components/part-picker';
import { RemoveButton, SignOffBox } from '@/components/ui';
import { getCtx } from '@/lib/session';
import { adminSnapshot } from '@/lib/snapshot';
import { componentAllergens } from '@/lib/rollup';

export default async function ComponentPage({ params }: PageProps<'/admin/components/[id]'>) {
  const { id } = await params;
  const ctx = await getCtx();
  const [snap, { data: parts }] = await Promise.all([
    adminSnapshot(ctx),
    ctx.supabase.from('component_parts').select('id, item_id, child_component_id').eq('component_id', id),
  ]);
  const c = snap.components.find((x) => x.id === id);
  if (!c) notFound();
  const usedIn = snap.dishes.filter((d) => d.parts.some((p) => p.componentId === id));

  return (
    <div className="space-y-4">
      {ctx.canEdit ? (
        <form action={renameComponent} className="flex items-center gap-2">
          <input type="hidden" name="id" value={id} />
          <input className="h1 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 py-1 -mx-2 outline-none hover:border-line focus:border-brand" name="name" defaultValue={c.name} aria-label="Component name" />
          <button className="btn">Rename</button>
        </form>
      ) : <h1 className="h1">{c.name}</h1>}
      <SignOffBox snapshot={snap} type="component" id={id} factsChangedAt={c.factsChangedAt} canEdit={ctx.canEdit} what="this recipe is complete and correct" />
      {componentAllergens(snap, id).size > 0 && <p className="flex flex-wrap items-center gap-2 text-sm">Carries <AllergenTags snap={snap} tags={componentAllergens(snap, id)} /></p>}

      <div className="card space-y-3">
        <p className="h2">What goes in it</p>
        <ul className="divide-y divide-line">
          {(parts ?? []).map((p) => {
            const item = snap.items.find((i) => i.id === p.item_id);
            const sub = snap.components.find((x) => x.id === p.child_component_id);
            return (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <Link className="link font-medium" href={item ? `/admin/items/${item.id}` : `/admin/components/${sub?.id}`}>{item?.name ?? sub?.name}</Link>
                <span className="flex items-center gap-2">
                  {item ? <AllergenTags snap={snap} tags={item.allergens} /> : sub && <AllergenTags snap={snap} tags={componentAllergens(snap, sub.id)} />}
                  {ctx.canEdit && <RemoveButton action={removeComponentPart} id={p.id} name={item?.name ?? sub?.name} />}
                </span>
              </li>
            );
          })}
          {!parts?.length && <li className="hint py-2">Empty. Add every ingredient, even water, so nothing is missed. Type a name below to find it or add it.</li>}
        </ul>
        {ctx.canEdit && (
          <div className="border-t border-line pt-3">
            <PartPicker parent={`component:${id}`} allergens={snap.allergens} options={[
              ...snap.items.map((i) => ({ kind: 'item' as const, id: i.id, name: i.name })),
              ...snap.components.filter((x) => x.id !== id).map((x) => ({ kind: 'component' as const, id: x.id, name: x.name })),
            ]} />
          </div>
        )}
      </div>

      {usedIn.length > 0 && (
        <p className="hint">Used in {usedIn.length === 1 ? '1 dish' : `${usedIn.length} dishes`}: {usedIn.map((d, i) => <span key={d.id}>{i > 0 && ', '}<Link className="link" href={`/admin/dishes/${d.id}`}>{d.name}</Link></span>)}. Signing off here covers it everywhere.</p>
      )}
      {ctx.canEdit && (
        <form action={deleteRow}>
          <input type="hidden" name="table" value="components" /><input type="hidden" name="id" value={id} />
          <button className="btn-danger">Delete component</button>
        </form>
      )}
    </div>
  );
}
