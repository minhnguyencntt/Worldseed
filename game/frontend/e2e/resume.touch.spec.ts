import { test, expect, type Page } from '@playwright/test';
import { waitForLayoutSettled } from './settle';

// Phone touch: play a little (walk, loot the wardrobe, go outside), reload, and check the same screen,
// boy position, inventory and journal come back with no start screen.
const STORAGE_KEY = 'worldseed.gameState.v1';
const START = '[data-start-screen]';
const ROOM = '[data-room-screen]';
const GARDEN = '[data-garden-screen]';
const ROOM_CANVAS = `${ROOM} [data-region="viewport"] canvas`;
const BAR = `${ROOM} [data-action-bar]`;
const SPAWN = { x: 160, y: 130 };
const DOOR = { x: 160, y: 170 };

type Pt = { x: number; y: number };
interface Saved {
  started: boolean;
  screen: string;
  position: Pt;
  inventory: { id: string }[];
  journal: string[];
  looted: string[];
}

async function saved(page: Page): Promise<Saved | null> {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }, STORAGE_KEY);
}

async function tapRoom(page: Page, rx: number, ry: number): Promise<void> {
  await waitForLayoutSettled(page);
  const box = await page.locator(ROOM_CANVAS).boundingBox();
  if (!box) throw new Error('room canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  const x = box.x + box.width / 2 + (rx - 160) * zoom;
  const y = box.y + box.height / 2 + (ry - 90) * zoom;
  await page.touchscreen.tap(x, y);
}

test.describe('resume after reload, phone touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('walk, loot, go outside, reload: same screen, position, inventory and journal', async ({ page }) => {
    test.setTimeout(150000);

    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await waitForLayoutSettled(page);
    await expect(page.locator(START)).toBeVisible();
    await page.getByRole("button", { name: /start adventure/i }).tap();
    await expect(page.locator(START)).toHaveCount(0, { timeout: 5000 });
    await expect(page.locator(ROOM_CANVAS)).toBeVisible({ timeout: 15000 });

    // walk
    await tapRoom(page, 200, 150);
    await expect
      .poll(async () => {
        const s = await saved(page);
        return s ? Math.hypot(s.position.x - SPAWN.x, s.position.y - SPAWN.y) : 0;
      }, { timeout: 20000 })
      .toBeGreaterThan(20);

    // loot the wardrobe
    await tapRoom(page, 270, 50);
    await expect(page.locator(`${BAR} [data-action="search"]`)).toBeVisible({ timeout: 30000 });
    await page.locator(`${BAR} [data-action="search"]`).tap();
    await expect(page.locator('[data-region="dialogue"] [data-dialogue-text]')).toHaveText(/travel cloak/i, { timeout: 10000 });
    await page.locator(`${BAR} [data-action="loot"]`).tap();
    await expect.poll(async () => (await saved(page))?.inventory.map((i) => i.id)).toEqual(['travel-cloak']);

    // go outside through the door
    await tapRoom(page, DOOR.x, DOOR.y);
    const choice = page.locator('[data-door-choice]');
    await expect(choice).toBeVisible({ timeout: 30000 });
    await waitForLayoutSettled(page);
    await choice.locator('[data-action="go"]').tap();
    await expect(page.locator(GARDEN)).toBeVisible({ timeout: 15000 });
    await expect.poll(async () => (await saved(page))?.screen).toBe('garden');
    await waitForLayoutSettled(page);

    // let the saved state settle, then record it
    let before: Saved | null = null;
    await expect
      .poll(async () => {
        before = await saved(page);
        return before?.screen === 'garden' && before.journal.length > 0;
      })
      .toBe(true);
    const b = before!;
    expect(b.started).toBe(true);
    expect(b.looted).toContain('wardrobe');

    await page.reload();
    await waitForLayoutSettled(page);

    // same screen, no start screen
    await expect(page.locator(GARDEN)).toBeVisible({ timeout: 15000 });
    await expect(page.locator(START)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /start adventure/i })).toHaveCount(0);
    await expect(page.locator(ROOM)).toHaveCount(0);

    // same saved state
    const after = (await saved(page))!;
    expect(after.screen).toBe('garden');
    expect(after.position.x).toBeCloseTo(b.position.x, 0);
    expect(after.position.y).toBeCloseTo(b.position.y, 0);
    expect(after.inventory.map((i) => i.id)).toEqual(['travel-cloak']);
    expect(after.journal.slice(0, b.journal.length)).toEqual(b.journal);
    expect(after.looted).toEqual(b.looted);

    // the bag still holds the cloak
    await page.getByRole('button', { name: 'Open inventory' }).tap();
    const inventory = page.locator('[data-inventory]');
    await expect(inventory).toBeVisible({ timeout: 30000 });
    await expect(inventory.locator('[data-item="travel-cloak"] .inventory__name')).toHaveText('Travel Cloak');
  });
});
