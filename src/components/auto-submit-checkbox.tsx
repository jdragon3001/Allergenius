'use client';

/** A checkbox that saves its form the moment it changes, so a single yes/no needs no Save button. */
export function AutoSubmitCheckbox({ name, defaultChecked, label }: { name: string; defaultChecked: boolean; label: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} onChange={(e) => e.currentTarget.form?.requestSubmit()} /> {label}
    </label>
  );
}
