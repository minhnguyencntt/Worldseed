import { defineConfig, devices } from '@playwright/test';

// Playwright always starts a fresh dev server via dev:force (port 5180), never reusing one,
// so a stale pre-bundled dependency cache cannot blank the page.
const PORT = 5180;

export default defineConfig({
  testDir: 'e2e',
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  use: { baseURL: `http://localhost:${PORT}` },
  webServer: {
    command: 'npm run dev:force',
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
