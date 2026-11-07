'use client';

import { useActionState } from 'react';
import { signOff } from '@/app/actions';

export function SignOffButton({ type, id, seen, label, primary = true }: {
  type: 'item' | 'component' | 'dish'; id: string; seen: string; label: string; primary?: boolean;
}) {
  const [state, action, pending] = useActionState(signOff, undefined);
  return (
    <form action={action} className="space-y-1">
      <input type="hidden" name="target_type" value={type} />
      <input type="hidden" name="target_id" value={id} />
      <input type="hidden" name="seen_facts_at" value={seen} />
      <button className={primary ? 'btn-primary' : 'btn'} disabled={pending}>{label}</button>
      {state?.error && <p role="alert" className="text-sm text-danger-ink">{state.error}</p>}
    </form>
  );
}
