'use client';

export default function AdminError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="card border-danger-line bg-danger-soft">
      <p className="font-medium text-danger-ink">That didn&apos;t save.</p>
      <p className="mt-1 text-sm text-danger-ink">{error.message}</p>
      <button className="btn mt-3" onClick={reset}>Try again</button>
    </div>
  );
}
