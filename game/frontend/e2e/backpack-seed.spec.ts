import { test, expect, type Locator, type Page } from '@playwright/test';
import { gardenRoom } from '../src/room/rooms/gardenRoom';
import { waitForLayoutSettled } from './settle';

// The seed the Backpack gives once. A started save where the seed was looted from the Backpack lists it in the
// Backpack pane and plants it, in the flower pot in the boy's room or in the soil patch in the garden, and the seed
// leaves the inventory. A started save where the seed was never taken lists no seed in the Backpack pane.
const STORAGE_KEY = 'worldseed.gameState.v1';
const START = '[data-start-screen]';
const ROOM = '[data-room-screen]';
const GARDEN = '[data-garden-screen]';
const ROOM_CANVAS = `${ROOM} [data-region="viewport"] canvas`;
const GARDEN_CANVAS = `${GARDEN} [data-region="viewport"] canvas`;
const BAG = 'button[aria-label="Open inventory"]';
const INVENTORY = '[data-inventory]';
const SEED_ROW = `${INVENTORY} [data-item="seed"]`;
const SEED_USE = `${SEED_ROW} [data-action="use"]`;
const ROOM_SPAWN = { x: 160, y: 130 };
// The garden's own spawn: (165, 65) is inside the cottage roof block, so the boy could not walk from there.
const GARDEN_SPAWN = gardenRoom.spawn ?? { x: 165, y: 105 };
const SEED = { id: 'seed', name: 'Seed', description: 'A seed for the soil patch.', icon: 'seed' };
const PLANTED_IN_POT = /seed.*flower pot/i;
const PLANTED_IN_PATCH = 'Planted a seed in the soil patch.';

interface SavedGame {
  screen: string;
  position: { x: number; y: number };
  pot: string;
  patch: string;
  inventory: { id: string }[];
  looted: string[];
  journal: string[];
}

interface Mode {
  name: string;
  touch: boolean;
  viewport: { width: number; height: number };
}

const MODES: readonly Mode[] = [
  { name: 'desktop mouse', touch: false, viewport: { width: 1366, height: 768 } },
  { name: 'phone touch', touch: true, viewport: { width: 320, height: 568 } },
];

/** A started game with every field the loader needs. `taken` says whether the seed was looted from the Backpack. */
function savedGame(options: { taken: boolean; screen?: string; position?: { x: number; y: number } }): Record<string, unknown> {
  return {
    version: 2,
    started: true,
    screen: options.screen ?? 'room',
    position: options.position ?? ROOM_SPAWN,
    facing: 'down',
    doorUnlocked: false,
    dialogueLine: '',
    looted: options.taken ? ['backpack'] : [],
    lookedUnder: [],
    opened: [],
    inventory: options.taken ? [SEED] : [],
    purse: 0,
    journal: options.taken ? ['Looted Backpack: Seed'] : [],
    patch: 'empty',
    pot: 'empty',
    backpackOpened: true,
  };
}

async function enterWith(page: Page, save: Record<string, unknown>, canvas: string): Promise<void> {
  await page.goto('/');
  await page.evaluate(
    ({ key, save }) => {
      localStorage.clear();
      localStorage.setItem(key, JSON.stringify(save));
    },
    { key: STORAGE_KEY, save },
  );
  await page.reload();
  await waitForLayoutSettled(page);
  // A started save resumes on its own screen: START ADVENTURE is never clicked here.
  await expect(page.locator(START)).toHaveCount(0, { timeout: 5000 });
  await expect(page.locator(canvas)).toBeVisible({ timeout: 15000 });
  await waitForLayoutSettled(page);
}

async function press(locator: Locator, touch: boolean): Promise<void> {
  if (touch) await locator.tap();
  else await locator.click();
}

async function saved(page: Page): Promise<SavedGame | null> {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }, STORAGE_KEY);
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

for (const mode of MODES) {
  test.describe(`backpack seed, ${mode.name}`, () => {
    test.use({ viewport: mode.viewport, hasTouch: mode.touch, isMobile: mode.touch });

    test('a seed looted from the Backpack is listed and can be planted in the flower pot', async ({ page }) => {
      test.setTimeout(120000);
      await enterWith(page, savedGame({ taken: true }), ROOM_CANVAS);

      await openBag(page, mode.touch);
      await expect(page.locator(SEED_ROW)).toBeVisible();
      await expect(page.locator(SEED_USE)).toBeVisible();
      await press(page.locator(SEED_USE), mode.touch);
      await expect(page.locator(INVENTORY)).toBeHidden({ timeout: 10000 });

      // The boy walks to the pot and the seed goes in it; the seed leaves the inventory.
      await expect.poll(async () => (await saved(page))?.pot, { timeout: 30000 }).toBe('planted');
      const after = (await saved(page))!;
      expect(after.screen).toBe('room');
      expect(after.inventory.map((i) => i.id)).not.toContain('seed');
      expect(after.journal.some((line) => PLANTED_IN_POT.test(line))).toBe(true);

      await openBag(page, mode.touch);
      await expect(page.locator(SEED_ROW)).toHaveCount(0);
      await closeBag(page, mode.touch);
    });

    test('a seed looted from the Backpack is listed and can be planted in the soil patch', async ({ page }) => {
      test.setTimeout(120000);
      await enterWith(
        page,
        savedGame({ taken: true, screen: 'garden', position: GARDEN_SPAWN }),
        GARDEN_CANVAS,
      );
      await expect(page.locator(GARDEN)).toBeVisible({ timeout: 15000 });

      await openBag(page, mode.touch);
      await expect(page.locator(SEED_ROW)).toBeVisible();
      await expect(page.locator(SEED_USE)).toBeVisible();
      await press(page.locator(SEED_USE), mode.touch);
      await expect(page.locator(INVENTORY)).toBeHidden({ timeout: 10000 });

      // The boy walks to the soil patch and the seed goes in it; the seed leaves the inventory.
      await expect.poll(async () => (await saved(page))?.patch, { timeout: 30000 }).toBe('planted');
      const after = (await saved(page))!;
      expect(after.screen).toBe('garden');
      expect(after.pot).toBe('empty');
      expect(after.inventory.map((i) => i.id)).not.toContain('seed');
      expect(after.journal).toContain(PLANTED_IN_PATCH);
    });

    test('a started save where the seed was never taken lists no seed in the Backpack', async ({ page }) => {
      test.setTimeout(120000);
      await enterWith(page, savedGame({ taken: false }), ROOM_CANVAS);

      await openBag(page, mode.touch);
      await expect(page.locator(SEED_ROW)).toHaveCount(0);
      await expect(page.locator(SEED_USE)).toHaveCount(0);
      await closeBag(page, mode.touch);
    });
  });
}
