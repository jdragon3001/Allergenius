'use client';

import { useActionState, useState } from 'react';
import { EU14, FULL_LIST, PRESETS } from '@/lib/allergens';
import { createRestaurant, joinRestaurant } from '../actions';
import { ThemeToggle } from '@/components/theme-toggle';
import { keepForm } from '@/lib/keep-form';

export default function Setup() {
  const [created, create, creating] = useActionState(createRestaurant, undefined);
  const [joined, join, joining] = useActionState(joinRestaurant, undefined);
  const [picked, setPicked] = useState<string[]>([...PRESETS.us9, 'Mustard']);
  return (
    <main className="relative mx-auto grid max-w-4xl gap-6 px-4 py-12 md:grid-cols-2">
      <ThemeToggle className="absolute right-4 top-4" />
      <form action={create} onSubmit={keepForm(create)} className="card space-y-4">
        <h1 className="h2">Set up your restaurant</h1>
        <div>
          <label className="label" htmlFor="name">Restaurant name</label>
          <input className="input" id="name" name="name" required />
        </div>
        <div>
          <label className="label" htmlFor="slug">Menu web address</label>
          <div className="flex items-center gap-1 text-sm text-muted">
            <span>/r/</span>
            <input className="input" id="slug" name="slug" required pattern="[a-z0-9][a-z0-9\-]{1,48}" placeholder="joes-diner" />
          </div>
          <p className="hint mt-1">Lowercase letters, numbers and dashes.</p>
        </div>
        <div>
          <label className="label" htmlFor="display_name">Your name, as shown on sign-offs</label>
          <input className="input" id="display_name" name="display_name" required placeholder="Chef Mike" />
        </div>
        <fieldset>
          <legend className="label">Allergens to track</legend>
          <div className="mb-2 flex gap-2 text-sm">
            <span className="text-muted">Quick pick:</span>
            <button type="button" className="link" onClick={() => setPicked([...PRESETS.us9])}>US 9</button>
            <button type="button" className="link" onClick={() => setPicked(EU14)}>EU / UK 14</button>
            <button type="button" className="link" onClick={() => setPicked(FULL_LIST)}>All</button>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
            {FULL_LIST.map((n) => (
              <label key={n} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="allergen" value={n} checked={picked.includes(n)}
                  onChange={(e) => setPicked(e.target.checked ? [...picked, n] : picked.filter((x) => x !== n))} /> {n}
              </label>
            ))}
          </div>
          <p className="hint mt-2">You can add more, including your own, in Settings.</p>
        </fieldset>
        {created?.error && <p role="alert" className="text-sm text-danger-ink">{created.error}</p>}
        <button className="btn-primary w-full" disabled={creating}>Create restaurant</button>
      </form>

      <form action={join} onSubmit={keepForm(join)} className="card h-fit space-y-4">
        <h2 className="h2">Join your team</h2>
        <p className="hint">Ask your manager for the join code in Settings.</p>
        <div>
          <label className="label" htmlFor="code">Join code</label>
          <input className="input" id="code" name="code" required autoCapitalize="none" />
        </div>
        <div>
          <label className="label" htmlFor="jname">Your name</label>
          <input className="input" id="jname" name="display_name" required />
        </div>
        {joined?.error && <p role="alert" className="text-sm text-danger-ink">{joined.error}</p>}
        <button className="btn w-full" disabled={joining}>Join</button>
      </form>
    </main>
  );
}
