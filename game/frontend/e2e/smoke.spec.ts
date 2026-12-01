import { test, expect } from '@playwright/test';

// Smoke test for a dev server started with dependency re-optimisation forced
// (`npm run dev:force`, port 5180): the pre-bundled phaser dep is served with 200
// (not a stale-bundle 504 "Outdated Optimize Dep"), the start screen shows and
// the console has no errors or failed requests.
const START = '[data-start-screen]';
const BUTTON = '[data-region="button"] button';

test.describe('dev server smoke', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('phaser.js returns 200, the start screen shows, no console errors or failed requests', async ({ page }) => {
    const errors: string[] = [];
    const failed: string[] = [];
    const phaser: number[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('requestfailed', (r) => failed.push(`${r.url()} ${r.failure()?.errorText}`));
    page.on('response', (r) => {
      const url = new URL(r.url());
      if (/\/node_modules\/\.vite\/deps\/phaser\.js$/.test(url.pathname)) phaser.push(r.status());
      if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`);
    });

    await page.goto('/');
    expect(new URL(page.url()).port).toBe('5180');
    await expect(page.locator(START)).toBeVisible();
    await expect(page.locator(BUTTON)).toBeVisible();

    expect(phaser.length).toBeGreaterThan(0);
    expect(phaser.every((s) => s === 200)).toBe(true);
    expect(failed).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('the pre-bundled phaser dependency is fetchable directly with 200', async ({ request }) => {
    const res = await request.get('/node_modules/.vite/deps/phaser.js');
    expect(res.status()).toBe(200);
  });
});
