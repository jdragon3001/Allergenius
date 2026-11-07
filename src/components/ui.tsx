import { SignOffButton } from './sign-off-button';
import { daysLeft, indexSnapshot, signoffValid, type Snapshot, type State } from '@/lib/status';

import { fmtDate } from './fmt';

export const STATE_STYLE: Record<State, string> = {
  red: 'bg-danger-soft text-danger-ink border-danger-line',
  yellow: 'bg-warn-soft text-warn-ink border-warn-line',
  shared: 'bg-info-soft text-info-ink border-info-line',
  safe: 'bg-ok-soft text-ok-ink border-ok-line',
  unverified: 'bg-subtle text-ink border-line-strong',
};

const DOT: Record<State, string> = { red: 'bg-danger', yellow: 'bg-warn', shared: 'bg-info', safe: 'bg-ok', unverified: 'bg-muted' };
const STATE_ORDER: State[] = ['red', 'yellow', 'shared', 'unverified', 'safe'];
const INK: Record<State, string> = { red: 'text-danger-ink', yellow: 'text-warn-ink', shared: 'text-info-ink', safe: 'text-ok-ink', unverified: 'text-muted' };

/** A dish's allergens grouped by what guests see, one line per state instead of one tile per allergen. */
export function GuestPreview({ rows }: { rows: { name: string; state: State; note?: string }[] }) {
  return (
    <dl className="divide-y divide-line">
      {STATE_ORDER.filter((st) => rows.some((r) => r.state === st)).map((st) => {
        const list = rows.filter((r) => r.state === st);
        const notes = [...new Set(list.flatMap((r) => r.note ?? []))];
        return (
          <div key={st} className="grid gap-x-4 gap-y-0.5 py-2.5 text-sm sm:grid-cols-[11rem_1fr]">
            <dt className={`flex items-center gap-2 font-medium ${INK[st]}`}><span className={`h-2 w-2 rounded-full ${DOT[st]}`} aria-hidden />{STATE_LABEL[st]}</dt>
            <dd>{list.map((r) => r.name).join(', ')}{notes.length > 0 && <span className="text-muted"> · {notes.join('; ')}</span>}</dd>
          </div>
        );
      })}
    </dl>
  );
}

/** The small x at the end of a row. */
export function RemoveButton({ action, id, name }: { action: (f: FormData) => Promise<void>; id: string; name?: string }) {
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <button aria-label={`Remove ${name}`} title="Remove" className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-danger-soft hover:text-danger-ink">
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M18 6 6 18M6 6l12 12" /></svg>
      </button>
    </form>
  );
}

export const STATE_LABEL: Record<State, string> = {
  red: 'Contains',
  yellow: 'Can be made without',
  shared: 'Shared kitchen',
  safe: 'Safe',
  unverified: 'Not verified',
};

/** Who signed what, whether it still stands, and a button to sign again. */
export function SignOffBox({ snapshot, type, id, factsChangedAt, canEdit, what }: {
  snapshot: Snapshot; type: 'item' | 'component' | 'dish'; id: string; factsChangedAt: string; canEdit: boolean; what: string;
}) {
  const ix = indexSnapshot(snapshot);
  const s = ix.signoffs.get(id);
  const beforeAllergen = !!s && !!ix.newestAllergen && s.signedAt < ix.newestAllergen;
  const valid = signoffValid(ix, id, factsChangedAt) && !beforeAllergen;
  const reason = !s ? 'Never signed off.'
    : Date.parse(s.signedAt) < Date.parse(factsChangedAt) ? `Changed since ${s.signerName} signed off on ${fmtDate(s.signedAt)}.`
    : beforeAllergen ? 'An allergen was added to your list after this was signed off. Check it for the new allergen.'
    : `Signed off by ${s.signerName} on ${fmtDate(s.signedAt)}, which is past the ${snapshot.restaurant.recheckDays}-day recheck.`;
  return (
    <div className={`card flex flex-wrap items-center justify-between gap-3 ${valid ? 'border-ok-line' : 'border-warn-line bg-warn-soft'}`}>
      <div>
        <p className="font-medium">{valid ? 'Signed off' : 'Needs sign-off'}</p>
        <p className="hint">
          {valid ? `By ${s!.signerName} on ${fmtDate(s!.signedAt)}. Due again in ${daysLeft(ix, s!)} days.` : reason}
        </p>
      </div>
      {canEdit && (
        <SignOffButton type={type} id={id} seen={factsChangedAt} primary={!valid} label={`I confirm ${what}${valid ? ' again' : ''}`} />
      )}
    </div>
  );
}
