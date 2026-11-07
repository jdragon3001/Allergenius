import { createClient } from '@supabase/supabase-js';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { MenuView } from '@/components/menu-view';
import type { Snapshot } from '@/lib/status';

// Always the anonymous view, so staff on the iPad see exactly what guests see (no drafts).
async function load(slug: string) {
  const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
  const { data } = await anon.rpc('menu_snapshot', { p_slug: slug });
  return data as Snapshot | null;
}

export async function generateMetadata({ params }: PageProps<'/r/[slug]'>): Promise<Metadata> {
  const snap = await load((await params).slug);
  return { title: snap ? `${snap.restaurant.name} · Allergenius` : 'Menu not found' };
}

export default async function Menu({ params }: PageProps<'/r/[slug]'>) {
  const snap = await load((await params).slug);
  if (!snap) notFound();
  return <MenuView snap={snap} />;
}
