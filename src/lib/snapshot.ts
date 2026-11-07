import 'server-only';
import type { Ctx } from './session';
import type { Snapshot } from './status';

/** The same snapshot guests get, but with draft dishes, since the caller is a member. */
export async function adminSnapshot({ supabase, restaurant }: Ctx) {
  const { data, error } = await supabase.rpc('menu_snapshot', { p_slug: restaurant.slug });
  if (error) throw new Error(error.message);
  return data as Snapshot;
}
