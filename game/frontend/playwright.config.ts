import { defineConfig, devices } from '@playwright/test';

// Playwright owns its own dev server on a separate port, so a stale server left on 5180
// (whose pre-bundled deps return 504 and blank the page) is never reused or in the way.
const PORT = 5181;

export default defineConfig({
  testDir: 'e2e',
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  use: { baseURL: `http://localhost:${PORT}` },
  webServer: {
    command: `rm -rf node_modules/.vite && npx vite --force --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
