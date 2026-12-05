import { test, expect, type Locator, type Page } from '@playwright/test';
import { boysRoom } from '../src/room/rooms/boysRoom';
import { gardenRoom } from '../src/room/rooms/gardenRoom';
import { CELL_SIZE } from '../src/room/walkController';
import { waitForLayoutSettled } from './settle';

// Using the seed from the Backpack. In the boy's room the seed goes in the flower pot: the boy walks to the pot,
// the sprout shows in the room, the boy stays in the room and the seed leaves the Backpack. In the garden the same
// USE still walks the boy to the soil patch and plants it, and the pot stays empty.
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
const POT = boysRoom.objects.find((o) => o.id === 'pot')!;
const PATCH = gardenRoom.objects.find((o) => o.id === 'soil-patch')!;
const ROOM_SPAWN = { x: 160, y: 130 };
const GARDEN_SPAWN = gardenRoom.spawn ?? { x: 165, y: 65 };
const SEED = { id: 'seed', name: 'Seed', description: 'A seed for the soil patch.', icon: 'seed' };
const PLANTED_IN_POT = /seed.*flower pot/i;
const PLANTED_IN_PATCH = 'Planted a seed in the soil patch.';

type Pt = { x: number; y: number };

interface SavedGame {
  screen: string;
  position: Pt;
  pot: string;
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
  { name: 'phone touch', touch: true, viewport: { width: 320, height: 568 } },
];

/** A started game with every field the loader needs; the seed is in the Backpack unless overridden. */
function savedGame(overrides: Partial<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    version: 2,
    started: true,
    screen: 'room',
    position: ROOM_SPAWN,
    facing: 'down',
    doorUnlocked: false,
    dialogueLine: '',
    looted: [],
    lookedUnder: [],
    opened: [],
    inventory: [SEED],
    purse: 0,
    journal: [],
    patch: 'empty',
    pot: 'empty',
    backpackOpened: true,
    ...overrides,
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

/** The room's pot image and sprout sprites, as the Phaser room scene draws them. */
async function roomSproutShown(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const games: any[] = (window as any).Phaser?.GAMES ?? [];
    for (const game of games) {
      for (const scene of game.scene.getScenes(false)) {
        if (scene.sys?.settings?.key !== 'room') continue;
        for (const o of scene.children?.list ?? []) {
          if (o.texture?.key === 'pot-sprout' && o.visible) return true;
        }
      }
    }
    return false;
  });
}

/** True while a sprout is drawn in the garden scene. */
async function gardenSproutShown(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const games: any[] = (window as any).Phaser?.GAMES ?? [];
    for (const game of games) {
      for (const scene of game.scene.getScenes(false)) {
        if (scene.sys?.settings?.key !== 'garden') continue;
        for (const o of scene.children?.list ?? []) {
          if (o.texture?.key === 'garden-sprout' && o.visible) return true;
        }
      }
    }
    return false;
  });
}

for (const mode of MODES) {
  test.describe(`seed from the Backpack, ${mode.name}`, () => {
    test.use({ viewport: mode.viewport, hasTouch: mode.touch, isMobile: mode.touch });

    test('in the boy\'s room, using the seed from the Backpack plants the pot and keeps the boy in the room', async ({
      page,
    }) => {
      test.setTimeout(120000);
      await enterWith(page, savedGame(), ROOM_CANVAS);
      await expect.poll(() => roomSproutShown(page), { timeout: 15000 }).toBe(false);

      await openBag(page, mode.touch);
      await expect(page.locator(SEED_USE)).toBeVisible();
      await press(page.locator(SEED_USE), mode.touch);
      await expect(page.locator(INVENTORY)).toBeHidden({ timeout: 10000 });

      // The boy walks to the pot and the seed goes in it.
      await expect.poll(async () => (await saved(page))?.pot, { timeout: 30000 }).toBe('planted');
      await expect.poll(() => roomSproutShown(page), { timeout: 15000 }).toBe(true);

      const after = (await saved(page))!;
      expect(after.screen).toBe('room');
      expect(after.inventory.map((i) => i.id)).not.toContain('seed');
      expect(after.journal.some((line) => PLANTED_IN_POT.test(line))).toBe(true);
      // The boy stood beside the pot when he planted it, the same distance the garden planting allows.
      expect(Math.hypot(after.position.x - POT.position.x, after.position.y - POT.position.y)).toBeLessThanOrEqual(
        CELL_SIZE * 3,
      );

      // Still in the room: the room is on show, the garden is not.
      await expect(page.locator(ROOM)).toBeVisible();
      await expect(page.locator(GARDEN)).toBeHidden();

      // The seed is no longer in the Backpack.
      await openBag(page, mode.touch);
      await expect(page.locator(SEED_ROW)).toHaveCount(0);
      await closeBag(page, mode.touch);
    });

    test('in the garden, using the seed from the Backpack plants the soil patch as before and leaves the pot empty', async ({
      page,
    }) => {
      test.setTimeout(120000);
      await enterWith(
        page,
        savedGame({ screen: 'garden', position: GARDEN_SPAWN }),
        GARDEN_CANVAS,
      );
      await expect(page.locator(GARDEN)).toBeVisible({ timeout: 15000 });

      await openBag(page, mode.touch);
      await expect(page.locator(SEED_USE)).toBeVisible();
      await press(page.locator(SEED_USE), mode.touch);
      await expect(page.locator(INVENTORY)).toBeHidden({ timeout: 10000 });

      // The boy walks to the soil patch and the seed goes in it.
      await expect.poll(async () => (await saved(page))?.patch, { timeout: 30000 }).toBe('planted');
      await expect.poll(() => gardenSproutShown(page), { timeout: 15000 }).toBe(true);

      const after = (await saved(page))!;
      expect(after.screen).toBe('garden');
      expect(after.pot).toBe('empty');
      expect(after.inventory.map((i) => i.id)).not.toContain('seed');
      expect(after.journal).toContain(PLANTED_IN_PATCH);
      expect(Math.hypot(after.position.x - PATCH.position.x, after.position.y - PATCH.position.y)).toBeLessThanOrEqual(
        CELL_SIZE * 3,
      );
      await expect(page.locator(ROOM)).toBeHidden();
    });
  });
}
