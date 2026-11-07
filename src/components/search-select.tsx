'use client';

import { useEffect, useId, useRef, useState } from 'react';

export type Choice = { value: string; label: string; group: string };

/**
 * Type to filter, arrow keys + Enter to pick. "+ New" is always the first row.
 * The one search-and-pick control in the admin, so every list looks and behaves the same.
 */
export function SearchSelect({ choices, onPick, onCreate, placeholder, label }: {
  choices: Choice[]; onPick: (c: Choice) => void; onCreate: (term: string) => void; placeholder: string; label: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const listId = useId();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const close = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);

  const term = q.trim();
  const matches = choices.filter((c) => c.label.toLowerCase().includes(term.toLowerCase()));
  const rows: (Choice | null)[] = [null, ...matches]; // null = "+ New"
  const pick = (r: Choice | null) => {
    setOpen(false); setQ(''); setActive(0);
    if (r) onPick(r); else onCreate(term);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); setOpen(true);
      setActive((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length);
    } else if (e.key === 'Enter') {
      e.preventDefault(); if (open) pick(rows[active] ?? null);
    } else if (e.key === 'Escape') setOpen(false);
  };

  return (
    <div ref={box} className="relative">
      <input className="input" role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list" aria-label={label}
        aria-activedescendant={open ? `${listId}-${active}` : undefined} placeholder={placeholder} value={q}
        onFocus={() => setOpen(true)} onKeyDown={onKey} onChange={(e) => { setQ(e.target.value); setActive(0); setOpen(true); }} />
      {open && (
        <ul id={listId} role="listbox" className="absolute inset-x-0 z-30 mt-2 max-h-80 overflow-y-auto rounded-lg border border-line bg-surface p-2 shadow-lg">
          {rows.map((r, i) => (
            <li key={r?.value ?? 'new'} role="presentation">
              {r && r.group !== (rows[i - 1]?.group ?? '') && (
                <p className="px-3 pb-1 pt-2 text-xs font-medium uppercase tracking-wider text-muted">{r.group}</p>
              )}
              <div id={`${listId}-${i}`} role="option" aria-selected={i === active}
                onPointerDown={(e) => e.preventDefault()} onClick={() => pick(r)} onPointerMove={() => setActive(i)}
                className={`cursor-pointer rounded-lg px-3 py-2.5 text-sm ${i === active ? 'bg-subtle' : ''} ${r ? '' : 'font-medium text-brand-ink'}`}>
                {r ? r.label : term ? `+ New “${term}”` : '+ New ingredient or component'}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
