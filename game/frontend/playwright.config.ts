import { defineConfig, devices } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Playwright always starts a fresh dev server via dev:force (port 5180), never reusing one,
// so a stale pre-bundled dependency cache cannot blank the page.
const PORT = 5180;

// The e2e server writes suggestions to a throwaway database file, never to game/data/worldseed.db.
// One path is chosen per run and shared by the config and its workers through the environment.
const e2eDb = join(tmpdir(), `worldseed-e2e-${process.pid}-${Date.now()}.db`);
process.env.WORLDSEED_DB_PATH = e2eDb;

export default defineConfig({
  testDir: 'e2e',
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  use: { baseURL: `http://localhost:${PORT}` },
  webServer: {
    command: 'npm run dev:force',
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { WORLDSEED_DB_PATH: e2eDb },
  },
});
