import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  globalTeardown: './tests/cleanup.ts',
  timeout: 120_000,
  use: { baseURL: 'http://localhost:3100', ...devices['iPad (gen 7) landscape'], browserName: 'chromium', trace: 'retain-on-failure' },
  webServer: { command: 'PORT=3100 pnpm start', url: 'http://localhost:3100', reuseExistingServer: true },
});
