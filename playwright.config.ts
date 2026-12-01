import { defineConfig } from '@playwright/test';

/**
 * Browser checks against the built client + local preview server.
 *   npm run build && npm run test:e2e
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  use: {
    baseURL: 'http://localhost:5299',
    viewport: { width: 360, height: 640 },
  },
  webServer: {
    command: 'npx tsx scripts/preview-server.ts',
    url: 'http://localhost:5299',
    env: { PORT: '5299', PREVIEW_DAY: '5', PREVIEW_SEED: '2' },
    reuseExistingServer: false,
  },
});
