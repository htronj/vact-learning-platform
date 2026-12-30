import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    cloudflareTest({
      main: './apps/api/src/index.ts',
      miniflare: {
        // Match the API Worker's compatibility date using test-only bindings.
        compatibilityDate: '2026-12-01',
        bindings: {
          API_DOCS_ENABLED: 'true',
          SUPABASE_URL: 'https://vact-worker.test',
          SUPABASE_PUBLISHABLE_KEY: 'test-publishable-key',
        },
      },
    }),
  ],
  test: {
    include: ['apps/api/tests/workers/*.worker.mjs'],
    testTimeout: 30_000,
  },
});
