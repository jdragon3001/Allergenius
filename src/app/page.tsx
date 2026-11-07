import Link from 'next/link';
import { ThemeToggle } from '@/components/theme-toggle';

export default function Home() {
  return (
    <main className="relative mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-6 px-4 py-16">
      <ThemeToggle className="absolute right-4 top-4" />
      <h1 className="text-4xl font-semibold tracking-tight">Allergenius</h1>
      <p className="text-lg text-muted">
        Enter every dish once. Guests and servers pick their allergies and see what is
        <span className="font-medium text-danger-ink"> off limits</span>, what
        <span className="font-medium text-warn-ink"> can be made without</span>, and what is
        <span className="font-medium text-ok-ink"> safe</span>, as attested by your kitchen.
      </p>
      <div className="flex gap-3">
        <Link className="btn-primary" href="/login">Sign in or create a restaurant</Link>
      </div>
    </main>
  );
}
