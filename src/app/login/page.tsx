'use client';

import { useActionState } from 'react';
import { signIn } from '../actions';
import { ThemeToggle } from '@/components/theme-toggle';
import { keepForm } from '@/lib/keep-form';

export default function Login() {
  const [state, action, pending] = useActionState(signIn, undefined);
  return (
    <main className="relative mx-auto max-w-sm px-4 py-20">
      <ThemeToggle className="absolute right-4 top-4" />
      <h1 className="h1 mb-6">Sign in</h1>
      <form action={action} onSubmit={keepForm(action)} className="card space-y-4">
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input className="input" id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input className="input" id="password" name="password" type="password" autoComplete="current-password" minLength={8} required />
        </div>
        {state?.error && <p role="alert" className="text-sm text-danger-ink">{state.error}</p>}
        <div className="flex gap-2">
          <button className="btn-primary flex-1" name="mode" value="signin" disabled={pending}>Sign in</button>
          <button className="btn flex-1" name="mode" value="signup" disabled={pending}>Create account</button>
        </div>
      </form>
    </main>
  );
}
