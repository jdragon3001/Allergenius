'use client';

import { useEffect, useRef, useState } from 'react';

/** A dropdown of tick boxes with a search box. Closes on Escape or a tap outside. */
export function AllergenPicker({ label, placeholder, options, value, onChange }: {
  label: string; placeholder: string; options: { id: string; name: string }[]; value: string[]; onChange: (v: string[]) => void;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [q, setQ] = useState('');
  useEffect(() => {
    const close = (e: Event) => {
      if (ref.current?.open && (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current.contains(e.target as Node))) ref.current.open = false;
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close); };
  }, []);
  const names = options.filter((o) => value.includes(o.id)).map((o) => o.name);
  const shown = options.filter((o) => o.name.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <details ref={ref} className="group relative" onToggle={(e) => !e.currentTarget.open && setQ('')}>
      <summary aria-label={label} className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-md border border-line-strong bg-surface px-3 py-2 transition-colors hover:border-ink group-open:border-ink [&::-webkit-details-marker]:hidden">
        <span className={names.length ? 'font-medium' : 'text-muted'}>{names.length ? names.join(', ') : placeholder}</span>
        <svg className="h-4 w-4 shrink-0 text-muted transition-transform group-open:rotate-180" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="m6 9 6 6 6-6" /></svg>
      </summary>
      <div className="absolute inset-x-0 z-30 mt-2 rounded-lg border border-line bg-surface p-2 shadow-lg">
        <input type="search" className="input" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} aria-label={`Search ${label.toLowerCase()}`} />
        <ul className="mt-1 max-h-72 overflow-y-auto">
          {shown.map((o) => (
            <li key={o.id}>
              <label className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 hover:bg-subtle">
                <input type="checkbox" checked={value.includes(o.id)}
                  onChange={() => onChange(value.includes(o.id) ? value.filter((x) => x !== o.id) : [...value, o.id])} />
                {o.name}
              </label>
            </li>
          ))}
          {shown.length === 0 && <li className="px-3 py-2.5 text-sm text-muted">Nothing matches &quot;{q}&quot;. Ask your server.</li>}
        </ul>
        {value.length > 0 && <button type="button" className="link mt-1 px-3 py-2 text-sm" onClick={() => onChange([])}>Clear</button>}
      </div>
    </details>
  );
}
