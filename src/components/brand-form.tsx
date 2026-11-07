'use client';

import { useState } from 'react';
import { updateBranding } from '@/app/actions';
import { supabaseBrowser } from '@/lib/supabase/browser';
import { DEFAULT_ACCENTS as DEFAULTS, Logo, brandStyle, type Brand } from './brand';

export function BrandForm({ restaurantId, initial, canEdit }: { restaurantId: string; initial: Brand; canEdit: boolean }) {
  const [b, setB] = useState({ ...initial, accent: initial.accent ?? DEFAULTS.accent, accent2: initial.accent2 ?? DEFAULTS.accent2 });
  const [two, setTwo] = useState(!!initial.logoDark);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const set = (patch: Partial<typeof b>) => setB((x) => ({ ...x, ...patch }));

  const upload = async (file: File, key: 'logoLight' | 'logoDark') => {
    setBusy('Uploading…'); setErr('');
    try {
      const path = `${restaurantId}/${crypto.randomUUID()}-${file.name.replace(/[^\w.]/g, '_')}`;
      const store = supabaseBrowser().storage.from('logos');
      const { error } = await store.upload(path, file);
      if (error) return setErr(error.message.includes('mime') ? 'Use a PNG, JPG or WebP image.' : error.message);
      set({ [key]: store.getPublicUrl(path).data.publicUrl });
    } finally { setBusy(''); }
  };

  const picker = (key: 'logoLight' | 'logoDark', label: string) => (
    <div className="flex items-center gap-3">
      <div className={`flex h-14 w-28 shrink-0 items-center justify-center rounded-lg border border-line ${key === 'logoDark' ? 'bg-black' : 'bg-white'}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {b[key] ? <img src={b[key]!} alt="" className="max-h-10 max-w-24 object-contain" /> : <span className="text-xs text-muted">No logo</span>}
      </div>
      <div className="flex flex-wrap gap-2">
        <label className={`btn ${canEdit ? 'cursor-pointer' : 'pointer-events-none opacity-50'}`}>
          {b[key] ? `Replace ${label}` : `Upload ${label}`}
          <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={!canEdit}
            onChange={(e) => e.target.files?.[0] && upload(e.target.files[0], key)} />
        </label>
        {b[key] && canEdit && <button type="button" className="btn" onClick={() => set({ [key]: null })}>Remove</button>}
      </div>
    </div>
  );

  const color = (key: 'accent' | 'accent2', label: string, hint: string) => (
    <label className="flex items-center gap-3">
      <input type="color" name={key} value={b[key]!} disabled={!canEdit} onChange={(e) => set({ [key]: e.target.value })}
        className="h-11 w-14 shrink-0 cursor-pointer rounded-lg border border-line bg-surface p-1" />
      <span><span className="block text-sm font-medium">{label}</span><span className="hint">{hint}</span></span>
    </label>
  );

  const preview = (theme: 'light' | 'dark') => (
    <div data-theme={theme} style={brandStyle(b)} className="rounded-lg border border-line p-4">
      <div className="flex h-10 items-center"><Logo brand={{ ...b, logoDark: two ? b.logoDark : null }} className="h-9 max-w-40" />
        {!b.logoLight && !b.logoDark && <span className="font-serif text-xl">{b.name}</span>}</div>
      <p className="mt-4 font-serif text-xs uppercase tracking-[0.2em] text-accent-ink">Mains</p>
      <div className="mt-2 flex items-baseline gap-2">
        <span className="font-serif text-lg">House special</span>
        <span className="mb-1 flex-1 border-b border-dotted border-line-strong" /><span className="font-serif">$16</span>
      </div>
      <p className="mt-3 flex items-center justify-between gap-3">
        <span className="link text-sm">Clear for next guest</span>
        <span className="btn-primary px-3 py-1.5">Open menu</span>
      </p>
    </div>
  );

  return (
    <form action={updateBranding} className="card space-y-5">
      <div>
        <p className="h2">Branding</p>
        <p className="hint">Your logo and colors on the guest menu and this dashboard. Allergy colors (red, amber, green) never change.</p>
      </div>
      <input type="hidden" name="logo_light" value={b.logoLight ?? ''} />
      <input type="hidden" name="logo_dark" value={two ? b.logoDark ?? '' : ''} />
      <div className="space-y-3">
        {picker('logoLight', 'logo')}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={two} disabled={!canEdit} onChange={(e) => setTwo(e.target.checked)} /> Use a different logo in dark mode</label>
        {two && picker('logoDark', 'dark-mode logo')}
        {!two && <p className="hint">With one logo, dark mode shows it on a small white tile so dark lettering stays visible.</p>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {color('accent', 'Main color', 'Buttons and links')}
        {color('accent2', 'Second color', 'Menu section headings')}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">{preview('light')}{preview('dark')}</div>
      {(busy || err) && <p className={`text-sm ${err ? 'text-danger-ink' : 'text-muted'}`} role="status">{busy || err}</p>}
      {canEdit && (
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" disabled={!!busy}>Save branding</button>
          <button type="button" className="btn" onClick={() => set(DEFAULTS)}>Reset colors</button>
        </div>
      )}
    </form>
  );
}
