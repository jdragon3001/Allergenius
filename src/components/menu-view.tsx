'use client';

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { byCourse, dishStatus, indexSnapshot, type Snapshot, type State } from '@/lib/status';
import { fmtDate } from './fmt';
import { ThemeToggle } from './theme-toggle';
import { Logo, brandStyle } from './brand';
import { AllergenPicker } from './allergen-picker';
import { TABLE_COOKIE } from '@/lib/table-mode';

const INK: Record<State, string> = { red: 'text-danger-ink', yellow: 'text-warn-ink', shared: 'text-info-ink', safe: 'text-ok-ink', unverified: 'text-muted' };
const DOT: Record<State, string> = { red: 'bg-danger', yellow: 'bg-warn', shared: 'bg-info', safe: 'bg-ok', unverified: 'bg-muted' };
const ORDER: State[] = ['safe', 'yellow', 'shared', 'unverified', 'red'];

const noSubscribe = () => () => {};

export function MenuView({ snap }: { snap: Snapshot }) {
  const [allergies, setAllergies] = useState<string[]>([]);
  const [stale, setStale] = useState(false);
  const tableMode = useSyncExternalStore(noSubscribe, () => document.cookie.split('; ').some((c) => c.startsWith(`${TABLE_COOKIE}=`)), () => false);
  const ix = useMemo(() => indexSnapshot(snap), [snap]);
  const names = new Map(snap.allergens.map((a) => [a.id, a.name]));

  useEffect(() => {
    // Dev stylesheet URLs are not content-hashed, so the worker's cache-first copy would go stale; offline is production-only.
    if (process.env.NODE_ENV === 'production') navigator.serviceWorker?.register('/sw.js').then(() => navigator.serviceWorker.ready).then(async () => {
      // The worker missed this first load, so save it now: the next offline open has the page and everything it needs.
      const assets = performance.getEntriesByType('resource').map((r) => r.name).filter((n) => n.includes('/_next/static/'));
      await (await caches.open('menu-v2')).addAll([location.href, ...new Set(assets)]);
    }).catch(() => {});
    else navigator.serviceWorker?.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).then(() => caches.keys()).then((ks) => ks.forEach((k) => caches.delete(k)));
    // A freshly served page is seconds old; anything older came from the offline cache.
    // An offline copy only warns once it is older than the restaurant's own recheck period.
    const check = () => setStale(Date.now() - Date.parse(snap.generatedAt) > snap.restaurant.recheckDays * 86_400_000);
    check();
    const t = setInterval(check, 30_000);
    return () => clearInterval(t);
  }, [snap.generatedAt, snap.restaurant.recheckDays]);

  const dishes = snap.dishes.filter((d) => d.active).map((d) => ({
    d,
    s: dishStatus(ix, d, allergies),
  }));
  const shown = dishes
    .filter(({ s }) => !(allergies.length && s.state === 'red'))
    .sort((a, b) => (allergies.length ? ORDER.indexOf(a.s.state) - ORDER.indexOf(b.s.state) : 0));
  const count = (st: State[]) => dishes.filter(({ s }) => st.includes(s.state)).length;
  // ponytail: usual course order, then anything else A to Z; add a per-section sort field if menus need custom order.
  const sections = [...new Set(snap.dishes.filter((d) => d.active).map((d) => d.section))]
    .sort(byCourse);
  const picked = allergies.map((a) => names.get(a)).join(', ');

  const where = (s: ReturnType<typeof dishStatus>) =>
    s.sharedAt?.length ? `Uses the shared ${s.sharedAt.map((x) => x.toLowerCase()).join(' and ')}` : 'Prepared in a shared kitchen';
  const line = (s: ReturnType<typeof dishStatus>) => {
    switch (s.state) {
      case 'safe': return <>Safe for {picked}. Checked by {s.attestedBy}, {fmtDate(s.attestedAt!)}.</>;
      case 'yellow': return <>Can be made without {s.because.join(', ')}: <b className="font-medium">{s.removals.join('. ')}.</b>{s.sharedKitchen && ` ${where(s)}.`} Tell your server.</>;
      case 'shared': return <>No {s.because.join(', ')} ingredients, but {where(s).toLowerCase()}. Ask your server.</>;
      case 'unverified': return <>Not verified recently for {s.because.join(', ')}. Ask your server.</>;
    }
  };

  const row = ({ d, s }: (typeof dishes)[number]) => (
    <li key={d.id} className="py-4">
      <div className="flex items-baseline gap-2">
        <h3 className="font-serif text-xl leading-snug">{d.name}</h3>
        {d.price && <>
          <span className="mb-1.5 min-w-6 flex-1 border-b border-dotted border-line-strong" aria-hidden />
          <span className="font-serif text-lg tabular-nums">{d.price}</span>
        </>}
      </div>
      {d.description && <p className="mt-0.5 max-w-prose text-[15px] leading-relaxed text-muted">{d.description}</p>}
      {allergies.length > 0 && (
        <p className={`mt-2 flex gap-2 text-sm leading-snug ${INK[s.state]}`}>
          <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${DOT[s.state]}`} aria-hidden />
          <span>{line(s)}</span>
        </p>
      )}
    </li>
  );

  const r = snap.restaurant;
  const hasLogo = !!(r.logoLight || r.logoDark);

  return (
    <div data-brand style={brandStyle(r)} className="min-h-screen">
      <main className="relative mx-auto max-w-2xl px-5 pb-24 pt-16">
        <ThemeToggle className="absolute right-3 top-3" />
        <header className="flex flex-col items-center text-center">
          <Logo brand={r} className="h-24 max-w-72" />
          <h1 className={hasLogo ? 'sr-only' : 'font-serif text-4xl font-medium tracking-tight sm:text-5xl'}>{r.name}</h1>
          <p className="mt-4 text-sm tracking-wide text-muted">Tell your server about any allergy before you order.</p>
        </header>
        {stale && (
          <p className="mt-6 rounded-lg border border-warn-line bg-warn-soft px-4 py-3 text-sm text-warn-ink" role="status">
            This saved copy is from {new Date(snap.generatedAt).toLocaleDateString()}. Reload when you&apos;re online, and check with your server.
          </p>
        )}

        {/* Every allergen visible at once; only the short summary of what's picked follows the guest down the menu. */}
        <div className="mt-8">
          <AllergenPicker label="Allergies" placeholder="Pick allergies or anything you avoid" options={snap.allergens} value={allergies} onChange={setAllergies} />
        </div>

        {allergies.length > 0 && (
          <div className="sticky top-0 z-10 -mx-5 mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-y border-line bg-paper/95 px-5 py-3 text-sm backdrop-blur">
            <span className="tabular-nums text-muted">
              <b className="font-medium text-ink">{picked}</b>: <b className="font-medium text-ok-ink">{count(['safe'])} safe</b> · {count(['yellow', 'shared', 'unverified'])} ask · {count(['red'])} hidden
            </span>
            <button type="button" className="link ml-auto" onClick={() => setAllergies([])}>Clear for next guest</button>
          </div>
        )}


        {sections.map((sec) => {
          const list = shown.filter(({ d }) => d.section === sec);
          return list.length > 0 && (
            <section key={sec} className="mt-10">
              <h2 className="flex items-center gap-4 font-serif text-sm uppercase tracking-[0.2em] text-accent-ink">
                {sec}<span className="h-px flex-1 bg-line" aria-hidden />
              </h2>
              <ul className="mt-1 divide-y divide-line">{list.map(row)}</ul>
            </section>
          );
        })}
        {dishes.length === 0 && <p className="mt-10 text-center text-muted">No dishes are on the menu yet.</p>}
        <p className="mt-16 text-center text-xs text-muted">Allergy details checked by the kitchen · Updated {new Date(snap.generatedAt).toLocaleDateString()}</p>
        {tableMode && <p className="mt-3 text-center text-xs"><a className="link" href="/login">Staff sign in</a></p>}
      </main>
    </div>
  );
}
