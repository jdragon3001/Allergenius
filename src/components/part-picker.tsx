'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { addPart, createPart } from '@/app/actions';
import { AllergenPicker } from './allergen-picker';
import { SearchSelect, type Choice } from './search-select';

type Option = { kind: 'item' | 'component'; id: string; name: string };

const toChoices = (options: Option[]): Choice[] => [
  ...options.filter((o) => o.kind === 'component').sort((a, b) => a.name.localeCompare(b.name)).map((o) => ({ value: `component:${o.id}`, label: o.name, group: 'Components' })),
  ...options.filter((o) => o.kind === 'item').sort((a, b) => a.name.localeCompare(b.name)).map((o) => ({ value: `item:${o.id}`, label: o.name, group: 'Ingredients' })),
];

/** Add an existing ingredient or component to a dish or component, or create one in place and add it. */
export function PartPicker({ options, allergens, parent }: { options: Option[]; allergens: { id: string; name: string }[]; parent: string }) {
  const [pending, start] = useTransition();
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1 sm:max-w-md">
          <SearchSelect label="Add an ingredient or component" placeholder="Search or add an ingredient…" choices={toChoices(options)}
            onPick={(c) => start(() => addPart(parent, c.value))} onCreate={(term) => setDraft(term)} />
        </div>
        {pending && <span className="text-sm text-muted" role="status">Adding…</span>}
      </div>
      {draft !== null && <CreatePanel key={draft} name={draft} options={options} allergens={allergens} parent={parent} onDone={() => setDraft(null)} />}
    </div>
  );
}

function CreatePanel({ name: initial, options, allergens, parent, onDone }: {
  name: string; options: Option[]; allergens: { id: string; name: string }[]; parent: string; onDone: () => void;
}) {
  const [pending, start] = useTransition();
  const [kind, setKind] = useState<'item' | 'component'>('item');
  const [name, setName] = useState(initial);
  const [contains, setContains] = useState<string[]>([]);
  const [may, setMay] = useState<string[]>([]);
  const [parts, setParts] = useState<Choice[]>([]);
  const [checked, setChecked] = useState(false);
  const [err, setErr] = useState('');

  const create = () => start(async () => {
    setErr('');
    const res = await createPart({
      parent, kind, name, sign: checked, parts: parts.map((p) => p.value),
      allergens: [...contains.map((id) => [id, 'contains'] as const), ...may.filter((id) => !contains.includes(id)).map((id) => [id, 'may_contain'] as const)],
    });
    if (res?.error) setErr(res.error); else onDone();
  });

  const tab = (k: 'item' | 'component', label: string) => (
    <button type="button" aria-pressed={kind === k} onClick={() => setKind(k)}
      className={`rounded px-3 py-1 text-sm ${kind === k ? 'bg-surface font-medium shadow-xs' : 'text-muted hover:text-ink'}`}>{label}</button>
  );

  return (
    <div className="space-y-4 rounded-lg border border-line bg-paper p-4" role="group" aria-label="New ingredient or component">
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex gap-0.5 rounded-md bg-subtle p-0.5">{tab('item', 'Ingredient')}{tab('component', 'Component')}</div>
        <p className="hint">{kind === 'item' ? 'One thing, bought or raw.' : 'Made here from several ingredients, like a sauce.'}</p>
      </div>
      <div>
        <label className="label" htmlFor="new-part-name">Name</label>
        <input id="new-part-name" className="input" value={name} onChange={(e) => setName(e.target.value)} />
      </div>

      {kind === 'item' ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div><p className="label">Contains</p>
            <AllergenPicker label="Contains" placeholder="None" options={allergens} value={contains} onChange={setContains} /></div>
          <div><p className="label">May contain</p>
            <AllergenPicker label="May contain" placeholder="None" options={allergens} value={may} onChange={setMay} /></div>
        </div>
      ) : (
        <div>
          <p className="label">What&apos;s in it</p>
          {parts.length > 0 && (
            <ul className="mb-2 flex flex-wrap gap-2">
              {parts.map((p) => (
                <li key={p.value} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface py-1 pl-3 pr-1.5 text-sm">
                  {p.label}{p.value.startsWith('new:') && <span className="text-xs text-muted">new</span>}
                  <button type="button" aria-label={`Remove ${p.label}`} onClick={() => setParts(parts.filter((x) => x !== p))}
                    className="inline-flex h-5 w-5 items-center justify-center rounded-full text-muted hover:bg-subtle hover:text-ink">×</button>
                </li>
              ))}
            </ul>
          )}
          <SearchSelect label="Add to this component" placeholder="Search or add an ingredient…" choices={toChoices(options)}
            onPick={(c) => !parts.some((p) => p.value === c.value) && setParts([...parts, c])}
            onCreate={(term) => term && setParts([...parts, { value: `new:${term}`, label: term, group: 'New' }])} />
          {parts.some((p) => p.value.startsWith('new:')) && (
            <p className="hint mt-2">New ingredients start with no allergens and show guests &quot;Not verified&quot; until you open them and set their allergens.</p>
          )}
        </div>
      )}

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
        {kind === 'item' ? 'I’ve checked these allergens against the label' : 'This is everything that goes in it'}
      </label>
      {err && <p className="text-sm text-danger-ink" role="alert">{err}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn-primary" disabled={pending || !name.trim() || (kind === 'component' && !parts.length)} onClick={create}>
          {pending ? 'Adding…' : 'Create and add'}
        </button>
        <button type="button" className="btn" onClick={onDone}>Cancel</button>
        {kind === 'item' && (
          <Link className="link ml-auto text-sm" href={`/admin/items/new?${new URLSearchParams({ name, attach: parent })}`}>
            Has a barcode or label? Use the full form
          </Link>
        )}
      </div>
    </div>
  );
}
