import 'server-only';
import { redirect } from 'next/navigation';
import { supabaseServer } from './supabase/server';

export type Role = 'owner' | 'manager' | 'staff';
export type Ctx = Awaited<ReturnType<typeof getCtx>>;

/** Signed-in user plus their restaurant. Authorization itself is enforced by RLS in Postgres. */
export async function getCtx() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { data: member } = await supabase
    .from('members')
    .select('role, display_name, restaurants(id, name, slug, join_code, recheck_days, logo_light, logo_dark, accent, accent2)')
    .eq('user_id', user.id)
    .limit(1)
    .maybeSingle<{ role: Role; display_name: string; restaurants: { id: string; name: string; slug: string; join_code: string; recheck_days: number;
      logo_light: string | null; logo_dark: string | null; accent: string | null; accent2: string | null } }>();
  if (!member) redirect('/setup');
  return {
    supabase,
    user,
    role: member.role,
    name: member.display_name,
    restaurant: member.restaurants,
    canEdit: member.role !== 'staff',
  };
}

export async function getEditor() {
  const ctx = await getCtx();
  if (!ctx.canEdit) throw new Error('Only owners and managers can change the menu.');
  return ctx;
}
