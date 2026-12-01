import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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

  it('uses the same port in baseURL, webServer url and the dev:force script', () => {
    const pkg = JSON.parse(
      readFileSync(resolve(__dirname, '../package.json'), 'utf8'),
    ) as { scripts: Record<string, string> };
    const scriptPort = /--port\s+(\d+)/.exec(pkg.scripts['dev:force'])?.[1];
    const urlPort = new URL(ws.url).port;
    const basePort = new URL(String(config.use?.baseURL)).port;
    expect(scriptPort).toBeDefined();
    expect(urlPort).toBe(scriptPort);
    expect(basePort).toBe(scriptPort);
  });

  it('never reuses an existing server', () => {
    expect(ws.reuseExistingServer).toBe(false);
  });

  it('allows a cold start with a rebuilt dependency cache (at least 60s)', () => {
    expect(ws.timeout).toBeGreaterThanOrEqual(60_000);
  });
});
