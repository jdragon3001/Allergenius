import Link from 'next/link';
import QRCode from 'qrcode';
import { headers } from 'next/headers';
import { startTableMode } from '@/app/actions';
import { getCtx } from '@/lib/session';
import { adminSnapshot } from '@/lib/snapshot';
import { dueForRecheck } from '@/lib/status';

export default async function AdminHome() {
  const ctx = await getCtx();
  const snap = await adminSnapshot(ctx);
  const due = dueForRecheck(snap);
  const h = await headers();
  const url = `${h.get('x-forwarded-proto') ?? 'http'}://${h.get('host')}/r/${ctx.restaurant.slug}`;
  const qr = await QRCode.toString(url, { type: 'svg', margin: 1 });
  const live = snap.dishes.filter((d) => d.active).length;

  return (
    <div className="space-y-6">
      <h1 className="h1">Hi {ctx.name}</h1>
      <div className="card grid divide-y divide-line p-0 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {([
          ['/admin/dishes', live, `on the menu${snap.dishes.length > live ? `, ${snap.dishes.length - live} drafts` : ''}`, false],
          ['/admin/items', snap.items.length, 'ingredients', false],
          ['/admin/due', due.length, 'due for recheck', due.length > 0],
        ] as const).map(([href, n, label, warn]) => (
          <Link key={href} href={href} className="flex items-baseline gap-2 px-5 py-4 hover:bg-subtle">
            <span className={`font-serif text-3xl tabular-nums ${warn ? 'text-warn-ink' : ''}`}>{n}</span>
            <span className="text-sm text-muted">{label}</span>
          </Link>
        ))}
      </div>
      <div className="card flex flex-col items-start gap-4 sm:flex-row sm:items-center">
        <div className="w-32 shrink-0 rounded-md bg-white p-1" dangerouslySetInnerHTML={{ __html: qr }} />
        <div className="space-y-2">
          <p className="h2">Guest menu</p>
          <p className="hint">Print this code for tables. The menu keeps working if the wifi drops.</p>
          <a className="link block w-fit break-all" href={url}>{url}</a>
          <form action={startTableMode} className="pt-3">
            <button className="btn">Use this device at a table</button>
            <p className="hint mt-2">Signs this device out and shows only the menu. Staff sign in again to get back.</p>
          </form>
        </div>
      </div>
      {snap.dishes.length === 0 && <div className="card space-y-2">
        <p className="h2">How to set up</p>
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          <li><Link className="link" href="/admin/items">Ingredients</Link>: scan the barcode on each product, or paste the label text. Confirm the allergens.</li>
          <li><Link className="link" href="/admin/components">Components</Link>: anything made here, like sauces and doughs, built once (for example, house aioli).</li>
          <li><Link className="link" href="/admin/stations">Stations</Link>: check the shared fryer, grill and anything else dishes share.</li>
          <li><Link className="link" href="/admin/dishes">Dishes</Link>: add ingredients and components, mark what can be left off, tick the stations it uses, then sign off.</li>
        </ol>
      </div>}
    </div>
  );
}
