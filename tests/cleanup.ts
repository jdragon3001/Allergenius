// Test runs sign up throwaway users (t-…, owner-…, staff-… @example.com). This deletes them and the
// restaurants they own, so the local database only holds the demo and your own data.
// Wired as vitest globalSetup (runs before and after) and playwright globalTeardown.
import { createClient } from '@supabase/supabase-js';

const TEST_EMAIL = /^(t|owner|staff)-[a-z0-9]+@example\.com$/;

export async function teardown() {
  process.loadEnvFile('.env.local');
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  // ponytail: one page of 1000 users; after the first cleanup each run leaves only a handful.
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (error) return console.warn(`Test cleanup skipped, local Supabase unreachable: ${error.message}`);
  const ids = data.users.filter((u) => TEST_EMAIL.test(u.email ?? '')).map((u) => u.id);
  if (!ids.length) return;

  // Restaurants first: deleting them cascades the sign-offs that would otherwise block deleting the users.
  const { data: owned, error: e1 } = await admin.from('members').select('restaurant_id').in('user_id', ids).eq('role', 'owner');
  if (e1) throw e1;
  const { error: e2 } = await admin.from('restaurants').delete().in('id', owned.map((m) => m.restaurant_id));
  if (e2) throw e2;
  for (const id of ids) {
    const { error: e3 } = await admin.auth.admin.deleteUser(id);
    if (e3) throw e3;
  }
}

// Vitest calls the default before the run and the function it returns after; playwright ignores the return.
export default async function cleanup() {
  await teardown();
  return teardown;
}
