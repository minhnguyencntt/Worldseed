import { describe, it, expect } from 'vitest';
import config from '../playwright.config';

// Playwright must always boot a fresh dev server via dev:force, so a stale
// node_modules/.vite cache cannot blank the page.
describe('playwright webServer config', () => {
  const ws = config.webServer as {
    command: string;
    url: string;
    reuseExistingServer?: boolean;
    timeout?: number;
  };

  it('starts the server with npm run dev:force', () => {
    expect(ws.command.trim()).toBe('npm run dev:force');
  });

  it('keeps port 5180 for the url and baseURL', () => {
    expect(ws.url).toBe('http://localhost:5180');
    expect(config.use?.baseURL).toBe('http://localhost:5180');
  });

  it('never reuses an existing server', () => {
    expect(ws.reuseExistingServer).toBe(false);
  });

  it('allows a cold start with a rebuilt dependency cache (at least 60s)', () => {
    expect(ws.timeout).toBeGreaterThanOrEqual(60_000);
  });
});
