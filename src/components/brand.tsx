import type { CSSProperties } from 'react';

export type Brand = { name: string; logoLight?: string | null; logoDark?: string | null; accent?: string | null; accent2?: string | null };

export const DEFAULT_ACCENTS = { accent: '#18181b', accent2: '#52525b' };

/** Inline style for a [data-brand] wrapper; globals.css derives every brand token from these two. The defaults stay out so dark mode can flip them. */
export const brandStyle = (b: Brand) => ({
  ...(b.accent && b.accent !== DEFAULT_ACCENTS.accent && { '--a1': b.accent }),
  ...(b.accent2 && b.accent2 !== DEFAULT_ACCENTS.accent2 && { '--a2': b.accent2 }),
}) as CSSProperties;

/** The restaurant's logo for the current theme, or its name when there is none. */
export function Logo({ brand, className = 'h-12' }: { brand: Brand; className?: string }) {
  const { logoLight, logoDark, name } = brand;
  if (!logoLight && !logoDark) return null;
  /* eslint-disable @next/next/no-img-element -- logos are user uploads of unknown size, served by Supabase */
  if (logoLight && logoDark) {
    return (<>
      <img src={logoLight} alt={name} className={`${className} w-auto object-contain dark:hidden`} />
      <img src={logoDark} alt={name} className={`${className} hidden w-auto object-contain dark:block`} />
    </>);
  }
  // One logo for both themes: on dark it sits on a light tile, since most logos are drawn for white paper.
  return <img src={(logoLight ?? logoDark)!} alt={name} className={`${className} w-auto object-contain dark:rounded-lg dark:bg-white dark:p-1.5`} />;
}
