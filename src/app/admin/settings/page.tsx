import { addAllergen, setMemberRole, updateAllergenKeywords, updateRestaurant } from '@/app/actions';
import { getCtx } from '@/lib/session';
import { BrandForm } from '@/components/brand-form';
import { FULL_LIST, LIBRARY } from '@/lib/allergens';

export default async function Settings() {
  const ctx = await getCtx();
  const { supabase, restaurant } = ctx;
  const [{ data: members }, { data: allergens }] = await Promise.all([
    supabase.from('members').select('user_id, role, display_name').eq('restaurant_id', restaurant.id).order('display_name'),
    supabase.from('allergens').select('id, name, keywords').eq('restaurant_id', restaurant.id).order('sort'),
  ]);
  const owner = ctx.role === 'owner';
  // EU names (Eggs, Nuts…) are aliases of the same library entry, so they count as tracked.
  const missing = FULL_LIST.filter((n) => !(allergens ?? []).some((a) => a.name.toLowerCase() === n.toLowerCase() || (LIBRARY[a.name] && LIBRARY[a.name] === LIBRARY[n])));

  return (
    <div className="space-y-6">
      <h1 className="h1">Settings</h1>

      <form key={`${restaurant.name}|${restaurant.recheck_days}`} action={updateRestaurant} className="card grid gap-3 sm:grid-cols-2">
        <div><label className="label" htmlFor="name">Restaurant name</label>
          <input className="input" id="name" name="name" defaultValue={restaurant.name} disabled={!ctx.canEdit} /></div>
        <div><label className="label" htmlFor="recheck">Recheck every (days)</label>
          <input className="input" id="recheck" name="recheck_days" type="number" min={1} max={730} defaultValue={restaurant.recheck_days} disabled={!ctx.canEdit} /></div>
        <p className="hint sm:col-span-2">After this many days a sign-off expires and the dish shows &quot;Not verified&quot; until someone confirms it again.</p>
        {ctx.canEdit && <div><button className="btn">Save</button></div>}
      </form>

      <BrandForm restaurantId={restaurant.id} canEdit={ctx.canEdit} initial={{
        name: restaurant.name, logoLight: restaurant.logo_light, logoDark: restaurant.logo_dark, accent: restaurant.accent, accent2: restaurant.accent2,
      }} />

      <section className="card space-y-3">
        <p className="h2">Team</p>
        {ctx.canEdit && <p>Staff join code: <code className="rounded bg-subtle px-2 py-1 text-lg">{restaurant.join_code}</code></p>}
        <p className="hint">Staff can view everything. Managers and owners can edit and sign off.</p>
        <ul className="divide-y divide-line">
          {(members ?? []).map((m) => (
            <li key={m.user_id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>{m.display_name} <span className="hint">({m.role})</span></span>
              {owner && m.role !== 'owner' && (
                <form action={setMemberRole} className="flex gap-2">
                  <input type="hidden" name="user_id" value={m.user_id} />
                  <select name="role" defaultValue={m.role} className="rounded-md border border-line px-2 py-1.5" aria-label={`Role for ${m.display_name}`}>
                    <option value="staff">Staff</option><option value="manager">Manager</option><option value="remove">Remove from team</option>
                  </select>
                  <button className="btn py-1.5">Update</button>
                </form>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="card space-y-3">
        <p className="h2">Allergens</p>
        <p className="hint">Keywords drive the tagging suggestions when label text is pasted. Adding an allergen marks dishes not verified for it until someone signs them off again.</p>
        <ul className="divide-y divide-line">
          {(allergens ?? []).map((a) => (
            <li key={a.id} className="py-2">
              <form key={a.keywords.join()} action={updateAllergenKeywords} className="flex flex-wrap items-start gap-2">
                <input type="hidden" name="id" value={a.id} />
                <span className="w-44 pt-1.5 font-medium">{a.name}</span>
                <textarea className="input field-sizing-content min-h-0 flex-1 resize-none py-1.5 text-sm" rows={1} name="keywords" defaultValue={a.keywords.join(', ')} disabled={!ctx.canEdit} aria-label={`${a.name} keywords`} />
                {ctx.canEdit && <button className="btn py-1.5">Save</button>}
              </form>
            </li>
          ))}
        </ul>
        {ctx.canEdit && missing.length > 0 && (
          <form action={addAllergen} className="space-y-2 border-t border-line pt-3">
            <p className="text-sm font-medium">Add from the full list</p>
            <div className="flex flex-wrap gap-2">
              {missing.map((n) => <button key={n} name="name" value={n} className="rounded-full border border-line px-3 py-1 text-sm hover:border-brand hover:bg-brand-soft">+ {n}</button>)}
            </div>
          </form>
        )}
        {ctx.canEdit && (
          <form action={addAllergen} className="flex flex-wrap gap-2 border-t border-line pt-3">
            <input className="input sm:w-48" name="name" required placeholder="Blue cheese" aria-label="New allergen name" />
            <input className="input flex-1" name="keywords" placeholder="Keywords, comma separated (optional)" aria-label="Keywords" />
            <button className="btn">Add</button>
          </form>
        )}
      </section>
    </div>
  );
}
