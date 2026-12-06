import { test, expect, type Locator, type Page } from '@playwright/test';
import { waitForLayoutSettled } from './settle';

// The seed planting journey, by desktop mouse and by phone touch: a fresh game shows the seed in the
// backpack, the boy walks to the garden and says where it goes, the seed is planted in the soil patch
// and a sprout shows. Both survive a reload, and START OVER brings back the seed and an empty patch.
const STORAGE_KEY = 'worldseed.gameState.v1';
const START = '[data-start-screen]';
const ROOM = '[data-room-screen]';
const GARDEN = '[data-garden-screen]';
const ROOM_CANVAS = `${ROOM} [data-region="viewport"] canvas`;
const GARDEN_CANVAS = `${GARDEN} [data-region="viewport"] canvas`;
const GARDEN_TEXT = `${GARDEN} [data-region="dialogue"] [data-dialogue-text]`;
const BAG = 'button[aria-label="Open inventory"]';
const INVENTORY = '[data-inventory]';
const SEED_ROW = `${INVENTORY} [data-item="seed"]`;
const SEED_USE = `${SEED_ROW} [data-action="use"]`;
const START_OVER = '[data-start-over-button]';
const CONFIRM = '[data-confirm-dialog]';
const DOOR = { x: 160, y: 170 };
const TABLE = { x: 240, y: 110 };
const BACKPACK = { x: 110, y: 150 };
const WORLD_CHOICE = '[data-world-choice]';
const PATCH = { x: 56, y: 102 };
const HINT = /plant this seed at the soil patch/i;
const PLANTED = /something green will grow/i;

interface Saved {
  started: boolean;
  screen: string;
  patch: string;
  inventory: { id: string }[];
  journal: string[];
}

interface Mode {
  name: string;
  touch: boolean;
  viewport: { width: number; height: number };
}

const MODES: readonly Mode[] = [
  { name: 'desktop mouse', touch: false, viewport: { width: 1366, height: 768 } },
  { name: 'phone touch', touch: true, viewport: { width: 390, height: 844 } },
];

async function saved(page: Page): Promise<Saved | null> {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }, STORAGE_KEY);
}

async function press(locator: Locator, touch: boolean): Promise<void> {
  if (touch) await locator.tap();
  else await locator.click();
}

/** The screen point of a point in the 320x180 art, on the canvas as the game lays it out. */
async function artPoint(page: Page, canvas: string, ax: number, ay: number): Promise<{ x: number; y: number }> {
  const box = await page.locator(canvas).boundingBox();
  if (!box) throw new Error(`${canvas} has no box`);
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  return { x: box.x + box.width / 2 + (ax - 160) * zoom, y: box.y + box.height / 2 + (ay - 90) * zoom };
}

async function tapArt(page: Page, canvas: string, touch: boolean, ax: number, ay: number): Promise<void> {
  await waitForLayoutSettled(page);
  const p = await artPoint(page, canvas, ax, ay);
  if (touch) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
}

/** True while a sprout is drawn in the garden scene. */
async function sproutShown(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const games = (window as any).Phaser?.GAMES ?? [];
    for (const g of games) {
      for (const scene of g.scene.getScenes(false)) {
        if (scene.sys?.settings?.key !== 'garden') continue;
        for (const o of scene.children?.list ?? []) {
          if (o.texture?.key === 'garden-sprout' && o.visible) return true;
        }
      }
    }
    return false;
  });
}

async function startFresh(page: Page, touch: boolean): Promise<void> {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await waitForLayoutSettled(page);
  await expect(page.locator(START)).toBeVisible();
  await press(page.getByRole('button', { name: /start adventure/i }), touch);
  await expect(page.locator(START)).toHaveCount(0, { timeout: 5000 });
  await expect(page.locator(ROOM_CANVAS)).toBeVisible({ timeout: 15000 });
  await waitForLayoutSettled(page);
}

async function openBag(page: Page, touch: boolean): Promise<void> {
  await waitForLayoutSettled(page);
  await press(page.locator(BAG), touch);
  await expect(page.locator(INVENTORY)).toBeVisible({ timeout: 15000 });
  await waitForLayoutSettled(page);
}

async function closeBag(page: Page, touch: boolean): Promise<void> {
  await press(page.locator(`${INVENTORY} [data-action="close"]:not(.map__close)`), touch);
  await expect(page.locator(INVENTORY)).toBeHidden({ timeout: 10000 });
}

/** A fresh game has no seed: the boy searches the Backpack in the room and the seed is taken from it. */
async function takeSeedFromBackpack(page: Page, touch: boolean): Promise<void> {
  await tapArt(page, ROOM_CANVAS, touch, BACKPACK.x, BACKPACK.y);
  const bar = page.locator(`${ROOM} [data-action-bar]`);
  await expect(bar.locator('[data-action="search"]')).toBeVisible({ timeout: 30000 });
  await press(bar.locator('[data-action="search"]'), touch);
  await expect.poll(async () => ((await saved(page))?.inventory ?? []).map((i) => i.id), { timeout: 10000 }).toContain('seed');
  // The line is shown in full, then the room settles to its final height a moment later: the canvas moves
  // under a tap until then, so wait until its box has held still before the next tap.
  await expect(page.locator('[data-region="dialogue"] [data-dialogue-text]')).toHaveText(/under the bedroll/i, { timeout: 10000 });
  await waitForCanvasStill(page, ROOM_CANVAS, 1000);
  await waitForLayoutSettled(page);
}

/** Waits until the canvas box has not changed for `quietMs`, so a tap taken from it lands where the canvas is. */
async function waitForCanvasStill(page: Page, canvas: string, quietMs: number): Promise<void> {
  const deadline = Date.now() + 10000;
  let last = '';
  let since = Date.now();
  while (Date.now() < deadline) {
    const box = await page.locator(canvas).boundingBox();
    const now = JSON.stringify(box);
    if (now !== last) {
      last = now;
      since = Date.now();
    } else if (Date.now() - since >= quietMs) {
      return;
    }
    await page.waitForTimeout(100);
  }
  throw new Error(`${canvas} kept changing its box for 10s (last: ${last})`);
}

/** The door is locked until the boy takes the old key from the table. */
async function takeKeyFromTable(page: Page, touch: boolean): Promise<void> {
  await tapArt(page, ROOM_CANVAS, touch, TABLE.x, TABLE.y);
  const bar = page.locator(`${ROOM} [data-action-bar]`);
  await expect(bar.locator('[data-action="search"]')).toBeVisible({ timeout: 30000 });
  await press(bar.locator('[data-action="search"]'), touch);
  await press(bar.locator('[data-action="loot"]'), touch);
  await expect.poll(async () => ((await saved(page))?.inventory ?? []).map((i) => i.id)).toContain('old-key');
  // The loot line is shown before the door is tapped, so the action bar is settled.
  await expect(page.locator('[data-region="dialogue"] [data-dialogue-text]')).toHaveText(/you take .*old key/i, { timeout: 10000 });
  await waitForLayoutSettled(page);
}

async function walkToGarden(page: Page, touch: boolean): Promise<void> {
  await takeKeyFromTable(page, touch);
  await tapArt(page, ROOM_CANVAS, touch, DOOR.x, DOOR.y);
  const choice = page.locator('[data-door-choice]');
  await expect(choice).toBeVisible({ timeout: 30000 });
  await waitForLayoutSettled(page);
  await press(choice.locator('[data-action="go"]'), touch);
  const worlds = page.locator(WORLD_CHOICE);
  await expect(worlds).toBeVisible({ timeout: 15000 });
  await press(worlds.locator('[data-action="garden"]'), touch);
  await expect(page.locator(GARDEN)).toBeVisible({ timeout: 15000 });
  await waitForLayoutSettled(page);
}

for (const mode of MODES) {
  test.describe(`seed planting journey, ${mode.name}`, () => {
    test.use({ viewport: mode.viewport, hasTouch: mode.touch, isMobile: mode.touch });

    test('sees the seed, plants it in the garden, keeps it after reload, START OVER restores it', async ({ page }) => {
      test.setTimeout(240000);
      const touch = mode.touch;

      // A fresh game: the seed is taken from the backpack, then shows with its USE action.
      await startFresh(page, touch);
      await takeSeedFromBackpack(page, touch);
      expect((await saved(page))?.inventory.map((i) => i.id)).toEqual(['seed']);
      await openBag(page, touch);
      await expect(page.locator(SEED_ROW).locator('.inventory__name')).toHaveText('Seed');
      await expect(page.locator(SEED_USE)).toBeVisible();
      await closeBag(page, touch);

      // The garden: the boy says where the seed goes.
      await walkToGarden(page, touch);
      await expect(page.locator(GARDEN_TEXT)).toHaveText(HINT, { timeout: 15000 });

      // Planting: a touch taps the patch; a mouse uses the seed's USE in the backpack.
      if (touch) {
        await tapArt(page, GARDEN_CANVAS, true, PATCH.x, PATCH.y);
      } else {
        await openBag(page, false);
        await press(page.locator(SEED_USE), false);
        await expect(page.locator(INVENTORY)).toBeHidden({ timeout: 10000 });
      }
      await expect.poll(async () => (await saved(page))?.patch, { timeout: 30000 }).toBe('planted');
      await expect.poll(() => sproutShown(page), { timeout: 15000 }).toBe(true);
      await expect(page.locator(GARDEN_TEXT)).toHaveText(PLANTED, { timeout: 10000 });

      const planted = (await saved(page))!;
      expect(planted.inventory.map((i) => i.id)).not.toContain('seed');
      expect(planted.journal).toContain('Planted a seed in the soil patch.');

      // Reload: still in the garden, the sprout still there, the seed still gone.
      await page.reload();
      await waitForLayoutSettled(page);
      await expect(page.locator(GARDEN)).toBeVisible({ timeout: 15000 });
      await expect(page.locator(START)).toHaveCount(0);
      await expect.poll(() => sproutShown(page), { timeout: 15000 }).toBe(true);
      const reloaded = (await saved(page))!;
      expect(reloaded.patch).toBe('planted');
      expect(reloaded.inventory.map((i) => i.id)).not.toContain('seed');
      await openBag(page, touch);
      await expect(page.locator(SEED_ROW)).toHaveCount(0);
      await closeBag(page, touch);

      // START OVER: confirm, then a fresh game with the seed and an empty patch.
      const startOver = page.getByRole('button', { name: 'START OVER' }).and(page.locator(START_OVER));
      await expect(startOver).toBeVisible();
      await press(startOver, touch);
      await expect(page.locator(CONFIRM)).toBeVisible();
      await press(page.locator(CONFIRM).getByRole('button', { name: 'START OVER' }), touch);
      await expect(page.locator(START)).toBeVisible({ timeout: 10000 });
      await press(page.getByRole('button', { name: /start adventure/i }), touch);
      await expect(page.locator(ROOM_CANVAS)).toBeVisible({ timeout: 15000 });
      await waitForLayoutSettled(page);
      await expect.poll(async () => (await saved(page))?.patch, { timeout: 10000 }).toBe('empty');
      expect((await saved(page))!.inventory.map((i) => i.id)).toEqual([]);
      await takeSeedFromBackpack(page, touch);
      expect((await saved(page))!.inventory.map((i) => i.id)).toEqual(['seed']);

      await openBag(page, touch);
      await expect(page.locator(SEED_ROW)).toBeVisible();
      await closeBag(page, touch);

      await walkToGarden(page, touch);
      await expect(page.locator(GARDEN_TEXT)).toHaveText(HINT, { timeout: 15000 });
      expect(await sproutShown(page)).toBe(false);
    });
  });
}
