import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  use: { baseURL: 'http://127.0.0.1:4173', browserName: 'chromium' },
  webServer: { command: 'npm start', url: 'http://127.0.0.1:4173', reuseExistingServer: true, timeout: 15000 },
});
