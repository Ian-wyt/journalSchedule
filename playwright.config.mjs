import { defineConfig } from '@playwright/test';

const url = 'http://127.0.0.1:4174';

export default defineConfig({
  testDir: 'tests/browser',
  workers: 1,
  reporter: 'list',
  use: { baseURL: url, channel: 'chrome', trace: 'retain-on-failure' },
  webServer: { command: 'node scripts/dev.mjs --fixture --port 4174', url, reuseExistingServer: false },
});
