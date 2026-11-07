import Link from 'next/link';
import { ItemForm } from '@/components/item-form';
import { getEditor } from '@/lib/session';

export default async function NewItem({ searchParams }: PageProps<'/admin/items/new'>) {
  const { supabase, restaurant } = await getEditor();
  const sp = await searchParams;
  const one = (k: string) => String(sp[k] ?? '');
  const [kind, parentId] = one('attach').split(':');
  const [{ data: allergens }, { data: parent }] = await Promise.all([
    supabase.from('allergens').select('id, name, keywords').eq('restaurant_id', restaurant.id).order('sort'),
    // Only attach to a dish or recipe we can actually see; anything else just makes a plain ingredient.
    kind === 'dish' || kind === 'component'
      ? supabase.from(kind === 'dish' ? 'dishes' : 'components').select('id, name').eq('id', parentId).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const back = parent && `/admin/${kind === 'dish' ? 'dishes' : 'components'}/${parent.id}`;
  return (
    <div className="space-y-4">
      {back && <Link className="link text-sm" href={back}>← Back to {parent.name}</Link>}
      <h1 className="h1">{parent ? `New ingredient for ${parent.name}` : 'Add ingredient or product'}</h1>
      <ItemForm restaurantId={restaurant.id} allergens={allergens ?? []}
        attach={parent ? `${kind}:${parent.id}` : undefined}
        item={{ name: one('name'), brand: '', gtin: '', ingredients_text: '', source: 'manual', source_date: '', label_photo_path: '', allergens: {} }} />
    </div>
  );
}
