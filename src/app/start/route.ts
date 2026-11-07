import { NextResponse, type NextRequest } from 'next/server';
import { TABLE_COOKIE } from '@/lib/table-mode';
import { supabaseServer } from '@/lib/supabase/server';

// Where the native app opens: staff land on the admin side, a table tablet on its menu.
export async function GET(req: NextRequest) {
  const { data: { user } } = await (await supabaseServer()).auth.getUser();
  const slug = req.cookies.get(TABLE_COOKIE)?.value;
  const to = user ? '/admin' : slug ? `/r/${encodeURIComponent(slug)}` : '/login';
  return NextResponse.redirect(new URL(to, req.url));
}
