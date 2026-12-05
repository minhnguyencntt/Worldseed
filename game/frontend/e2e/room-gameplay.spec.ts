import { test, expect, type Page } from '@playwright/test';

// Gameplay walk-through: tap the floor, tap the wardrobe, Search then Loot, open the inventory
// from the bag button, reload, then check the restored state and that the console stayed clean.
const STORAGE_KEY = 'worldseed.gameState.v1';
const ROOM = '[data-room-screen]';
const START = '[data-start-screen]';
const DIALOGUE_TEXT = '[data-region="dialogue"] [data-dialogue-text]';
const SPAWN = { x: 160, y: 130 };

interface Saved {
  position: { x: number; y: number };
  looted: string[];
  inventory: { id: string; name: string; description: string; icon: string }[];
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

/** Tap a point given in room coordinates (320x180) on the Phaser canvas, mirroring its integer zoom. */
async function tapRoom(page: Page, rx: number, ry: number): Promise<void> {
  const canvas = page.locator(`${ROOM} [data-region="viewport"] canvas`);
  const box = await canvas.boundingBox();
  if (!box) throw new Error('room canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  await page.mouse.click(box.x + box.width / 2 + (rx - 160) * zoom, box.y + box.height / 2 + (ry - 90) * zoom);
}

/** Tap an object and wait for the boy to arrive (the Inspect/Search/Loot bar shows). */
async function tapObjectAndWaitForBar(page: Page, rx: number, ry: number): Promise<void> {
  await tapRoom(page, rx, ry);
  await expect(page.locator(`${ROOM} [data-action-bar] [data-action="search"]`)).toBeVisible({ timeout: 30000 });
}

test.describe('room gameplay with reload', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('walk, search and loot the wardrobe, open the inventory, reload, state and console stay right', async ({ page }) => {
    test.setTimeout(150000);
    const errors = collectErrors(page);

    // independent of other specs: start from empty storage
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    expect(await saved(page)).toBeNull();

    await enterRoom(page);

    // 1. tap the floor: the boy walks away from the spawn point
    await tapRoom(page, 200, 150);
    await expect
      .poll(async () => {
        const s = await saved(page);
        return s ? Math.hypot(s.position.x - SPAWN.x, s.position.y - SPAWN.y) : 0;
      }, { timeout: 15000 })
      .toBeGreaterThan(20);

    // 2. tap the wardrobe, Search, then Loot
    await tapObjectAndWaitForBar(page, 270, 50);
    const bar = page.locator(`${ROOM} [data-action-bar]`);
    await expect(bar.locator('[data-action="inspect"]')).toBeVisible();
    await expect(bar.locator('[data-action="loot"]')).toBeVisible();
    const text = page.locator(DIALOGUE_TEXT);

    await bar.locator('[data-action="search"]').click();
    await expect(text).toHaveText(/travel cloak/i, { timeout: 10000 });
    await bar.locator('[data-action="loot"]').click();
    await expect(text).toHaveText(/you take the travel cloak/i, { timeout: 10000 });
    await expect.poll(async () => (await saved(page))?.inventory.map((i) => i.id)).toEqual(['travel-cloak']);

    // 3. open the inventory from the bag button: icon, name and description of the cloak
    await page.getByRole('button', { name: 'Open inventory' }).click();
    const inventory = page.locator('[data-inventory]');
    await expect(inventory).toBeVisible({ timeout: 30000 });
    const cloak = inventory.locator('[data-item="travel-cloak"]');
    await expect(cloak).toHaveCount(1);
    await expect(cloak.locator('.inventory__name')).toHaveText('Travel Cloak');
    await expect(cloak.locator('.inventory__desc')).toHaveText('A warm green-brown cloak made for long roads.');
    const icon = cloak.locator('img.inventory__icon');
    await expect(icon).toBeVisible();
    await expect.poll(() => icon.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    await inventory.locator('[data-action="close"]:not(.map__close)').click();
    await expect(inventory).toBeHidden();

    // the state is saved before the reload
    let before: Saved | null = null;
    await expect
      .poll(async () => {
        before = await saved(page);
        return before?.journal.includes('Opened the backpack') ?? false;
      })
      .toBe(true);
    expect(before!.looted).toContain('wardrobe');
    expect(before!.journal.length).toBeGreaterThan(2);
    const journalBefore = before!.journal;

    // 4. reload: the world restores
    await page.reload();
    const after = await saved(page);
    expect(after).not.toBeNull();
    expect(after!.journal).toEqual(journalBefore);
    expect(after!.inventory.map((i) => i.id)).toEqual(['travel-cloak']);
    expect(after!.looted).toContain('wardrobe');
    expect(Math.hypot(after!.position.x - SPAWN.x, after!.position.y - SPAWN.y)).toBeGreaterThan(20);

    await enterRoom(page);

    // the wardrobe reports empty
    await tapObjectAndWaitForBar(page, 270, 50);
    await page.locator(`${ROOM} [data-action-bar] [data-action="loot"]`).click();
    await expect(page.locator(DIALOGUE_TEXT)).toHaveText(/wardrobe is empty/i, { timeout: 10000 });
    await expect.poll(async () => (await saved(page))?.inventory.length).toBe(1);

    // the cloak is still in the backpack, with the journal entries kept
    await page.getByRole('button', { name: 'Open inventory' }).click();
    await expect(inventory).toBeVisible({ timeout: 30000 });
    const restored = inventory.locator('[data-item="travel-cloak"]');
    await expect(restored.locator('.inventory__name')).toHaveText('Travel Cloak');
    await expect(restored.locator('.inventory__desc')).toHaveText('A warm green-brown cloak made for long roads.');
    await expect(restored.locator('img.inventory__icon')).toBeVisible();
    await expect.poll(async () => (await saved(page))?.journal.slice(0, journalBefore.length)).toEqual(journalBefore);

    expect(errors).toEqual([]);
  });
});
