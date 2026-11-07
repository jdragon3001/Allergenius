import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // `server-only` throws outside Next's server bundle; tests run server code directly.
  resolve: { alias: { 'server-only': fileURLToPath(new URL('./tests/server-only-stub.ts', import.meta.url)) } },
  // ponytail: 30s absorbs the local auth container's slow first request after idle.
  test: { testTimeout: 30_000, include: ['src/**/*.test.ts', 'tests/*.test.ts'], globalSetup: ['tests/cleanup.ts'] },
});
