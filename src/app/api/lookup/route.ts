import { NextResponse, type NextRequest } from 'next/server';
import { lookupBarcode } from '@/lib/lookup';
import { supabaseServer } from '@/lib/supabase/server';

// Server-side so the USDA key never ships to browsers.
export async function GET(req: NextRequest) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  // RLS only returns membership rows the caller belongs to; editors only, so the USDA quota isn't open to every signup.
  const { data: editor } = await supabase.from('members').select('role').eq('user_id', user.id).in('role', ['owner', 'manager']).limit(1).maybeSingle();
  if (!editor) return NextResponse.json({ error: 'Only owners and managers can look up products.' }, { status: 403 });
  const code = req.nextUrl.searchParams.get('code') ?? '';
  try {
    const hit = await lookupBarcode(code);
    return hit ? NextResponse.json(hit) : NextResponse.json({ error: 'Not found in USDA or Open Food Facts.' }, { status: 404 });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
