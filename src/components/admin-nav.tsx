'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function AdminNav({ links }: { links: [href: string, label: string][] }) {
  const path = usePathname();
  return (
    <nav className="-mx-4 flex gap-1 overflow-x-auto px-4 text-sm [scrollbar-width:none] md:mx-0 md:px-0">
      {links.map(([href, label]) => {
        const on = href === '/admin' ? path === href : path.startsWith(href);
        return (
          <Link key={href} href={href} aria-current={on ? 'page' : undefined}
            className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 transition-colors ${on ? 'bg-ink font-medium text-paper' : 'text-muted hover:bg-subtle hover:text-ink'}`}>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
