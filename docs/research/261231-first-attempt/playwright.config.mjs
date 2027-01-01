import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.', testMatch: 'guide.spec.mjs', workers: 1, retries: 1,
  timeout: 10_000, reporter: 'json', outputDir: process.env.GUIDE_OUT,
  use: {
    trace: process.env.GUIDE_TRACE, serviceWorkers: 'block',
    browserName: 'chromium', viewport: { width: 390, height: 700 },
  },
});
