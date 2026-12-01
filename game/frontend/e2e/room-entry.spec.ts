import { test, expect, type Page } from '@playwright/test';

// Start-to-room path: START ADVENTURE opens the room screen (signboard, subtitle, the boy's
// lines); there is no start button on the room.
const ROOM = '[data-room-screen]';
const START = '[data-start-screen]';
const PLACEHOLDER = '[data-scene="placeholder"]';
const BOY_LINES = 'HELLO, TRAVELER! I FOUND A TINY SEED. WILL YOU HELP ME GROW A WORLD?';

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  page.on('requestfailed', (r) => errors.push(`requestfailed: ${r.url()}`));
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(`http ${r.status()}: ${r.url()}`);
  });
  return errors;
}

test.describe('start to room', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('START ADVENTURE shows the room, no console errors', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await expect(page.locator(START)).toBeVisible();

    await page.getByRole('button', { name: /start adventure/i }).click();

    // the start screen fades out and goes away; the room stays
    await expect(page.locator(START)).toHaveCount(0, { timeout: 5000 });
    const room = page.locator(ROOM);
    await expect(room).toHaveCount(1);
    await expect(room).toBeVisible();

    await expect(room.getByRole('heading', { name: /journey log/i })).toBeVisible();
    await expect(room.getByText(/^day 0 • the departure$/i)).toBeVisible();

    // the boy's lines (typed out, so wait for the full text)
    await expect(room.locator('[data-region="dialogue"] [data-dialogue-text]')).toHaveText(BOY_LINES, { timeout: 10000 });

    expect(errors).toEqual([]);
  });
});
