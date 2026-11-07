import { startTransition, type FormEvent } from 'react';

/** Runs a form action without React's reset afterwards, so an error doesn't wipe what the person typed. */
export const keepForm = (action: (f: FormData) => void) => (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const form = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
  startTransition(() => action(form));
};
