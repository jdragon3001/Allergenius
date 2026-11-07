import Link from 'next/link';
import { notFound } from 'next/navigation';
import { deleteRow } from '@/app/actions';
import { ItemForm } from '@/components/item-form';
import { SignOffBox } from '@/components/ui';
import { getCtx } from '@/lib/session';
import { adminSnapshot } from '@/lib/snapshot';

export default async function ItemPage({ params }: PageProps<'/admin/items/[id]'>) {
  const { id } = await params;
  const ctx = await getCtx();
  const { supabase, restaurant } = ctx;
  const [{ data: item }, { data: allergens }, snap] = await Promise.all([
    supabase.from('items').select('*, item_allergens(allergen_id, kind)').eq('id', id).maybeSingle(),
    supabase.from('allergens').select('id, name, keywords').eq('restaurant_id', restaurant.id).order('sort'),
    adminSnapshot(ctx),
  ]);
  if (!item) notFound();
  const photo = item.label_photo_path
    ? (await supabase.storage.from('labels').createSignedUrl(item.label_photo_path, 600)).data?.signedUrl
    : null;
  const usedIn = [
    ...snap.components.filter((c) => c.parts.some((p) => p.itemId === id)).map((c) => ({ href: `/admin/components/${c.id}`, name: c.name })),
    ...snap.dishes.filter((d) => d.parts.some((p) => p.itemId === id)).map((d) => ({ href: `/admin/dishes/${d.id}`, name: d.name })),
  ];

  return (
    <div className="space-y-4">
      <h1 className="h1">{item.name}</h1>
      <SignOffBox snapshot={snap} type="item" id={id} factsChangedAt={item.facts_changed_at} canEdit={ctx.canEdit} what="these ingredients and allergens are correct" />
      {usedIn.length > 0 && (
        <p className="hint">Used in: {usedIn.map((u, i) => <span key={u.href}>{i > 0 && ', '}<Link className="link" href={u.href}>{u.name}</Link></span>)}</p>
      )}
      {photo && <a href={photo} target="_blank" className="link text-sm">View label photo on file</a>}
      {ctx.canEdit ? (
        <ItemForm restaurantId={restaurant.id} allergens={allergens ?? []} item={{
          id, name: item.name, brand: item.brand ?? '', gtin: item.gtin ?? '', ingredients_text: item.ingredients_text ?? '',
          source: item.source, source_date: item.source_date ?? '', label_photo_path: item.label_photo_path ?? '',
          allergens: Object.fromEntries((item.item_allergens as { allergen_id: string; kind: 'contains' | 'may_contain' }[]).map((a) => [a.allergen_id, a.kind])),
        }} />
      ) : (
        <p className="card whitespace-pre-wrap">{item.ingredients_text || 'No ingredient text.'}</p>
      )}
      {ctx.canEdit && (
        <form action={deleteRow}>
          <input type="hidden" name="table" value="items" />
          <input type="hidden" name="id" value={id} />
          <button className="btn-danger">Delete{usedIn.length ? ` (also removes it from ${usedIn.length} components or dishes)` : ''}</button>
        </form>
      )}
    </div>
  );
}
