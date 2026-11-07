import type { Metadata, Viewport } from 'next';
import { Newsreader } from 'next/font/google';
import './globals.css';

// Display type (headings, menu) is set in this; body text uses the device's own font.
const newsreader = Newsreader({ variable: '--font-newsreader', subsets: ['latin'] });

// Runs before paint so a dark-mode user never sees a white flash.
const themeScript = `try{document.documentElement.dataset.theme=localStorage.theme||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')}catch(e){}`;

export const metadata: Metadata = {
  title: 'Allergenius',
  description: 'Allergen-filtered menus, attested by the restaurant.',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Allergenius', statusBarStyle: 'default' },
};
export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f7f7f8' },
    { media: '(prefers-color-scheme: dark)', color: '#111113' },
  ],
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${newsreader.variable} h-full antialiased`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body className="min-h-full font-sans">{children}</body>
    </html>
  );
}
