import { test, expect, type Page } from '@playwright/test';

// Journey pane: after a few actions, tapping the JOURNEY LOG signboard opens a dialog with the journal
// entries in order; CLOSE (>= 44x44) returns to the room without moving the boy; the console stays clean.
const STORAGE_KEY = 'worldseed.gameState.v1';
const ROOM = '[data-room-screen]';
const START = '[data-start-screen]';

interface Saved {
  position: { x: number; y: number };
  journal: string[];
}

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

async function saved(page: Page): Promise<Saved | null> {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Saved) : null;
  }, STORAGE_KEY);
}

async function enterRoom(page: Page): Promise<void> {
  await expect(page.locator(START)).toBeVisible();
  await page.getByRole('button', { name: /start adventure/i }).click();
  await expect(page.locator(START)).toHaveCount(0, { timeout: 5000 });
  await expect(page.locator(ROOM)).toBeVisible();
  await expect(page.locator(`${ROOM} [data-region="viewport"] canvas`)).toBeVisible();
}

async function tapRoom(page: Page, rx: number, ry: number): Promise<void> {
  const canvas = page.locator(`${ROOM} [data-region="viewport"] canvas`);
  const box = await canvas.boundingBox();
  if (!box) throw new Error('room canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  await page.mouse.click(box.x + box.width / 2 + (rx - 160) * zoom, box.y + box.height / 2 + (ry - 90) * zoom);
}

test.describe('journey pane', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('signboard opens the entries in order, CLOSE keeps the boy where he is', async ({ page }) => {
    test.setTimeout(90000);
    const errors = collectErrors(page);

    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await enterRoom(page);

    // a few actions: walk to the wardrobe, Search, Loot
    await tapRoom(page, 270, 50);
    const bar = page.locator(`${ROOM} [data-action-bar]`);
    await expect(bar.locator('[data-action="search"]')).toBeVisible({ timeout: 15000 });
    await bar.locator('[data-action="search"]').click();
    await bar.locator('[data-action="loot"]').click();
    await expect.poll(async () => (await saved(page))?.journal.length ?? 0, { timeout: 10000 }).toBeGreaterThanOrEqual(2);

    // wait until the boy has settled and the position is saved, then record it
    let last = '';
    await expect
      .poll(async () => {
        const now = JSON.stringify((await saved(page))?.position);
        const stable = now === last;
        last = now;
        return stable;
      }, { timeout: 10000, intervals: [400] })
      .toBe(true);
    const before = (await saved(page))!;
    expect(before.journal.length).toBeGreaterThanOrEqual(2);

    // tap the JOURNEY LOG signboard
    const journey = page.locator('[data-journey]');
    await expect(journey).toBeHidden();
    await page.locator('[data-signboard] .signboard__title').click();

    const dialog = page.getByRole('dialog', { name: /journey log/i });
    await expect(dialog).toBeVisible();

    // the entries are listed in the order they were written
    const entries = dialog.locator('[data-entry]');
    await expect(entries).toHaveCount(before.journal.length);
    expect(await entries.allTextContents()).toEqual(before.journal);

    // CLOSE is at least 44x44
    const close = dialog.locator('[data-action="close"]');
    await expect(close).toBeVisible();
    const box = await close.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);

    await close.click();
    await expect(dialog).toBeHidden();
    await expect(page.locator(ROOM)).toBeVisible();

    // the boy has not moved
    await page.waitForTimeout(1000);
    const after = (await saved(page))!;
    expect(after.position).toEqual(before.position);

    expect(errors).toEqual([]);
  });
});
