import Link from 'next/link';
import { signOut } from '../actions';
import { getCtx } from '@/lib/session';
import { adminSnapshot } from '@/lib/snapshot';
import { dueForRecheck } from '@/lib/status';
import { AdminNav } from '@/components/admin-nav';
import { ThemeToggle } from '@/components/theme-toggle';
import { Logo, brandStyle } from '@/components/brand';

export default async function AdminLayout({ children }: LayoutProps<'/admin'>) {
  const ctx = await getCtx();
  const due = dueForRecheck(await adminSnapshot(ctx)).length;
  const r = ctx.restaurant;
  const brand = { name: r.name, logoLight: r.logo_light, logoDark: r.logo_dark, accent: r.accent, accent2: r.accent2 };
  return (
    <div data-brand style={brandStyle(brand)} className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-line bg-surface/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3">
          <Link href="/admin" className="flex items-center gap-2.5 font-serif text-xl font-medium tracking-tight">
            <Logo brand={brand} className="h-9 max-w-28" /><span className={r.logo_light || r.logo_dark ? 'sr-only' : ''}>{r.name}</span>
          </Link>
          <div className="order-last w-full md:order-none md:w-auto md:flex-1">
            <AdminNav links={[
              ['/admin', 'Home'],
              ['/admin/dishes', 'Dishes'],
              ['/admin/components', 'Components'],
              ['/admin/items', 'Ingredients'],
              ['/admin/stations', 'Stations'],
              ['/admin/due', `Recheck${due ? ` · ${due}` : ''}`],
              ['/admin/settings', 'Settings'],
            ]} />
          </div>
          <div className="ml-auto flex items-center gap-1">
            <Link href={`/r/${ctx.restaurant.slug}`} className="btn-primary px-3 py-1.5 whitespace-nowrap">Open menu</Link>
            <ThemeToggle />
            <form action={signOut}>
              <button className="whitespace-nowrap rounded-full px-3 py-1.5 text-sm text-muted hover:text-ink" title={`Signed in as ${ctx.name}`}>Sign out</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-10">{children}</main>
    </div>
  );
}
