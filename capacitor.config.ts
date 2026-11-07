import { readFileSync, writeFileSync } from 'node:fs';
import type { CapacitorConfig } from '@capacitor/cli';

// The app is the deployed site in a native shell (server actions can't be exported to static files).
// CAP_SERVER_URL is read by `cap sync`, so set it to the production URL before a store build.
const base = process.env.CAP_SERVER_URL ?? 'http://localhost:3100';

// The offline page runs inside the app at its own address, and can't load other files there, so the server's address goes in the page.
const offline = 'native/www/index.html';
writeFileSync(offline, readFileSync(offline, 'utf8').replace(/var SERVER_URL = .*;/, `var SERVER_URL = ${JSON.stringify(base)};`));

const config: CapacitorConfig = {
  appId: 'com.allergenius.app',
  appName: 'Allergenius',
  webDir: 'native/www',
  server: { url: base, appStartPath: '/start', errorPath: 'index.html', allowNavigation: [new URL(base).hostname], cleartext: base.startsWith('http://') },
  ios: { contentInset: 'always', limitsNavigationsToAppBoundDomains: true },
};

export default config;
