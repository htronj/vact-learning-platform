import { defineConfig } from '@playwright/test';
import { env } from 'node:process';
import { fileURLToPath, URL } from 'node:url';

const baseURL = 'http://127.0.0.1:4175';
export default defineConfig({
  testMatch: '*.pw.mjs',
  timeout: 60_000,
  use: {
    baseURL,
    browserName: 'chromium',
    channel: env.VACT_E2E_CHROMIUM_CHANNEL || undefined,
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    {
      name: 'mobile',
      use: {
        viewport: { width: 320, height: 640 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: {
    command: 'pnpm --filter web dev --host 127.0.0.1 --port 4175 --strictPort',
    cwd: fileURLToPath(new URL('../..', import.meta.url)),
    url: baseURL,
  },
});
