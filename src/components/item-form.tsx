'use client';

import { useCallback, useState } from 'react';
import { saveItem } from '@/app/actions';
import { suggestAllergens, type Allergen } from '@/lib/allergens';
import { supabaseBrowser } from '@/lib/supabase/browser';
import { Scanner } from './scanner';

type Kind = 'none' | 'contains' | 'may_contain';
export type ItemInput = {
  id?: string; name: string; brand: string; gtin: string; ingredients_text: string;
  source: 'usda' | 'off' | 'label' | 'manual'; source_date: string; label_photo_path: string;
  allergens: Record<string, Kind>;
};
const SOURCE: Record<ItemInput['source'], string> = {
  usda: 'USDA FoodData Central', off: 'Open Food Facts', label: 'Label photo', manual: 'Typed in',
};

export function ItemForm({ item, allergens, restaurantId, attach }: {
  item: ItemInput; allergens: Allergen[]; restaurantId: string; attach?: string;
}) {
  const [v, setV] = useState(item);
  const [scan, setScan] = useState(false);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [hints, setHints] = useState<{ flags: string[]; notes: string[]; changed: string[] }>({ flags: [], notes: [], changed: [] });
  const set = (patch: Partial<ItemInput>) => setV((x) => ({ ...x, ...patch }));

  const tag = (text: string) => {
    const r = suggestAllergens(text, allergens);
    const next: Record<string, Kind> = Object.fromEntries(allergens.map((a) => [a.id, 'none' as Kind]));
    r.suggestions.forEach((s) => (next[s.allergenId] = s.kind));
    // Highlight differences from what is saved, so a reviewer sees exactly what tagging would change.
    const changed = allergens.filter((a) => (item.allergens[a.id] ?? 'none') !== next[a.id]).map((a) => a.id);
    setHints({ flags: r.flags, notes: r.notes, changed });
    setV((x) => ({ ...x, allergens: next }));
  };

  const lookup = useCallback(async (code: string) => {
    setScan(false);
    setBusy('Looking up…');
    setMsg('');
    set({ gtin: code });
    try {
      const res = await fetch(`/api/lookup?code=${encodeURIComponent(code)}`);
      const body = await res.json();
      if (!res.ok) { setMsg(`${body.error} Take a photo of the label and paste its ingredient text below.`); return; }
      set({ name: body.name, brand: body.brand ?? '', gtin: body.gtin, ingredients_text: body.ingredients, source: body.source, source_date: body.date ?? '' });
      tag(body.ingredients);
      setMsg(`Found in ${SOURCE[body.source as 'usda' | 'off']}${body.date ? ` (record dated ${body.date})` : ''}. Check it against the jar you have: suppliers change recipes.`
        + (body.notEnglish ? ' This ingredient text is not in English, so tagging will miss allergens. Paste the English label text instead.' : ''));
    } finally { setBusy(''); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const upload = async (file: File) => {
    setBusy('Uploading photo…');
    try {
      const path = `${restaurantId}/${crypto.randomUUID()}-${file.name.replace(/[^\w.]/g, '_')}`;
      const { error } = await supabaseBrowser().storage.from('labels').upload(path, file);
      if (error) { setMsg(error.message); return; }
      set({ label_photo_path: path, source: v.source === 'manual' ? 'label' : v.source });
    } finally { setBusy(''); }
  };

  return (
    <form action={saveItem} className="space-y-5">
      {scan && <Scanner onCode={lookup} onClose={() => setScan(false)} />}
      {v.id && <input type="hidden" name="id" value={v.id} />}
      {attach && <input type="hidden" name="attach" value={attach} />}
      {(['source', 'source_date', 'label_photo_path'] as const).map((k) => <input key={k} type="hidden" name={k} value={v[k]} />)}

      <div className="card grid gap-3 sm:grid-cols-2">
        <div><label className="label" htmlFor="name">Name</label>
          <input className="input" id="name" name="name" required value={v.name} onChange={(e) => set({ name: e.target.value })} /></div>
        <div><label className="label" htmlFor="brand">Brand</label>
          <input className="input" id="brand" name="brand" value={v.brand} onChange={(e) => set({ brand: e.target.value })} /></div>
      </div>

      <div className="card space-y-3">
        <p className="h2">Barcode <span className="font-normal text-muted">(optional)</span></p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn" onClick={() => setScan(true)}>Scan barcode</button>
          <input className="input w-56 flex-none" name="gtin" inputMode="numeric" placeholder="Or type the number"
            value={v.gtin} onChange={(e) => set({ gtin: e.target.value })} />
          <button type="button" className="btn" disabled={!v.gtin || !!busy} onClick={() => lookup(v.gtin)}>Look up</button>
        </div>
        <p className="hint">No barcode? Skip this. Fresh food just needs a name and its allergens. No label at all? Ask the supplier, then set the allergens by hand.</p>
        {(busy || msg) && <p className="rounded-lg bg-subtle p-3 text-sm" role="status">{busy || msg}</p>}
      </div>

      <div className="card space-y-3">
        <p className="h2">Ingredients, exactly as on the label</p>
        <p className="hint">On iPhone or iPad, open the Camera on the label, tap the text icon, copy, and paste here.</p>
        <textarea className="input min-h-32" name="ingredients_text" aria-label="Ingredients" value={v.ingredients_text}
          onChange={(e) => set({ ingredients_text: e.target.value, source: v.source === 'usda' || v.source === 'off' ? 'label' : v.source })} />
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="btn" disabled={!v.ingredients_text} onClick={() => tag(v.ingredients_text)}>Tag allergens from this text</button>
          <label className="btn cursor-pointer">
            {v.label_photo_path ? 'Replace label photo' : 'Attach label photo'}
            <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          </label>
          <span className="hint">Source: {SOURCE[v.source]}{v.source_date ? `, dated ${v.source_date}` : ''}{v.label_photo_path ? ', photo kept on file' : ''}</span>
        </div>
        {hints.flags.length > 0 && (
          <p className="rounded-lg bg-warn-soft p-3 text-sm text-warn-ink">
            Check with the supplier: <b>{hints.flags.join(', ')}</b> can hide allergens.
          </p>
        )}
        {hints.notes.map((n) => <p key={n} className="rounded-lg bg-info-soft p-3 text-sm text-info-ink">{n}</p>)}
      </div>

      <div className="card space-y-3">
        <p className="h2">Allergens</p>
        <p className="hint">Tagging only suggests. You decide. Highlighted rows differ from what was last saved.</p>
        <div className="divide-y divide-line">
          {allergens.map((a) => (
            <div key={a.id} className={`flex flex-wrap items-center justify-between gap-2 py-2 ${hints.changed.includes(a.id) ? 'bg-warn-soft' : ''}`}>
              <span className="font-medium">{a.name}</span>
              <div className="inline-flex gap-0.5 rounded-md bg-subtle p-0.5" role="radiogroup" aria-label={a.name}>
                {(['none', 'contains', 'may_contain'] as Kind[]).map((k) => (
                  <label key={k} className={`cursor-pointer rounded border px-3 py-1 text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand ${(v.allergens[a.id] ?? 'none') === k
                    ? k === 'contains' ? 'border-danger-line bg-danger-soft font-medium text-danger-ink shadow-xs' : k === 'may_contain' ? 'border-info-line bg-info-soft font-medium text-info-ink shadow-xs' : 'border-line bg-surface font-medium text-ink shadow-xs'
                    : 'border-transparent text-muted hover:text-ink'}`}>
                    <input type="radio" className="sr-only" name={`allergen:${a.id}`} value={k} checked={(v.allergens[a.id] ?? 'none') === k}
                      onChange={() => set({ allergens: { ...v.allergens, [a.id]: k } })} />
                    {k === 'none' ? 'No' : k === 'contains' ? 'Contains' : 'May contain'}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" name="and_sign" value="1" disabled={!!busy}>Save and confirm these are correct</button>
        <button className="btn" disabled={!!busy}>Save as draft</button>
      </div>
    </form>
  );
}
