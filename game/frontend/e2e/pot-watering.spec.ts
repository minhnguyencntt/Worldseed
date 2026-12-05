import { test, expect, type Locator, type Page } from '@playwright/test';
import { boysRoom } from '../src/room/rooms/boysRoom';
import { QUESTS } from '../src/room/quests';
import { waitForLayoutSettled } from './settle';

// Watering the sprout in the flower pot, by touch, on a 320x568 phone and a 568x320 landscape phone.
// A planted pot offers WATER in the room's action bar when the boy is tapped at the pot. Tapping WATER:
// the boy's line mentions watering, the journey log shows the water-seed quest done, and the purse gains
// the quest coins once. Watering again and a reload add nothing. The WATER button is a 44 CSS px target,
// and the room signboard, dialogue, action bar and top-right HUD buttons stay on screen without overlapping.

const STORAGE_KEY = 'worldseed.gameState.v1';
const ROOM = '[data-room-screen]';
const CANVAS = `${ROOM} [data-region="viewport"] canvas`;
const BAR = `${ROOM} [data-action-bar]`;
const DIALOGUE_TEXT = `${ROOM} [data-region="dialogue"] [data-dialogue-text]`;
const JOURNAL_SIGNBOARD = `${ROOM} [data-testid="journey-signboard"]`;
const JOURNAL = '[data-journey]';
const INVENTORY = '[data-inventory]';
const POT = boysRoom.objects.find((o) => o.id === 'pot')!;
const SPAWN = { x: 160, y: 130 };
const WATER_SEED_REWARD = QUESTS.find((q) => q.id === 'water-seed')!.reward;
const WATER_SEED_TITLE = 'water-seed';
const WATER_LINE = /water/i;

const VIEWPORTS = [
  { name: 'portrait 320x568', width: 320, height: 568 },
  { name: 'landscape 568x320', width: 568, height: 320 },
];

type Pt = { x: number; y: number };
type Box = { x: number; y: number; width: number; height: number };

/** A started game in the room: the seed is planted in the flower pot, the water-seed quest is unfinished. */
function potSproutSave(): Record<string, unknown> {
  return {
    version: 2,
    started: true,
    screen: 'room',
    position: SPAWN,
    facing: 'down',
    doorUnlocked: false,
    dialogueLine: '',
    looted: [],
    lookedUnder: [],
    opened: [],
    inventory: [],
    purse: 0,
    journal: ['Woke up in my room.', 'Planted the seed in the flower pot.'],
    patch: 'empty',
    pot: 'planted',
    watered: false,
    backpackOpened: true,
  };
}

/** Opens the seeded save straight into the room. START ADVENTURE is never clicked on a started save. */
async function enterRoom(page: Page, save: Record<string, unknown>): Promise<void> {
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
  await expect(page.locator('[data-start-screen]')).toHaveCount(0, { timeout: 5000 });
  await expect(page.locator('[data-room-viewport][data-canvas-ready="true"]')).toBeVisible({ timeout: 15000 });
  await waitForLayoutSettled(page);
}

async function reloadRoom(page: Page): Promise<void> {
  await page.reload();
  await waitForLayoutSettled(page);
  await expect(page.locator('[data-room-viewport][data-canvas-ready="true"]')).toBeVisible({ timeout: 15000 });
  await waitForLayoutSettled(page);
}

async function saved(page: Page): Promise<{ purse: number; watered: boolean; journal: string[] } | null> {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }, STORAGE_KEY);
}

/** Clamps a point to the visible viewport: the room canvas can extend past the screen edge. */
function clampToViewport(page: Page, p: Pt): Pt {
  const vp = page.viewportSize()!;
  return {
    x: Math.min(Math.max(p.x, 0), vp.width - 1),
    y: Math.min(Math.max(p.y, 0), vp.height - 1),
  };
}

/** A touch on a room point (320x180 art), at the screen position the canvas draws it, clamped to the viewport. */
async function tapRoom(page: Page, rx: number, ry: number): Promise<void> {
  await waitForLayoutSettled(page);
  const box = await page.locator(CANVAS).boundingBox();
  if (!box) throw new Error('room canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  const p = clampToViewport(page, {
    x: box.x + box.width / 2 + (rx - 160) * zoom,
    y: box.y + box.height / 2 + (ry - 90) * zoom,
  });
  await page.touchscreen.tap(p.x, p.y);
}

/** The WATER button in the room's action bar. */
function waterButton(page: Page): Locator {
  return page.locator(BAR).getByRole('button', { name: 'WATER', exact: true });
}

/** The purse amount shown in the backpack. Opens the backpack and closes it again. */
async function purseShown(page: Page): Promise<number> {
  await waitForLayoutSettled(page);
  const bag = page.getByRole('button', { name: 'Open inventory' });
  await bag.scrollIntoViewIfNeeded();
  await bag.tap().catch(() => bag.click());
  const inventory = page.locator(INVENTORY);
  await expect(inventory).toBeVisible({ timeout: 15000 });
  const text = (await inventory.locator('[data-purse]').textContent()) ?? '';
  await inventory.locator('[data-action="close"]').first().tap().catch(() => inventory.locator('[data-action="close"]').first().click());
  await expect(inventory).toBeHidden({ timeout: 10000 });
  await waitForLayoutSettled(page);
  const amount = Number(text.trim().match(/-?\d+/)?.[0]);
  expect(Number.isNaN(amount), `purse text "${text}" has an amount`).toBe(false);
  return amount;
}

/** The journey log's status for the water-seed quest, read from the open log, then closed again. */
async function waterQuestStatus(page: Page): Promise<string | null> {
  await waitForLayoutSettled(page);
  await page.locator(JOURNAL_SIGNBOARD).tap();
  const log = page.locator(JOURNAL);
  await expect(log).toBeVisible({ timeout: 10000 });
  const status = await log.locator(`[data-quest="${WATER_SEED_TITLE}"]`).getAttribute('data-status');
  await log.getByRole('button', { name: 'Close journey log' }).tap();
  await expect(log).toBeHidden({ timeout: 10000 });
  await waitForLayoutSettled(page);
  return status;
}

interface Named {
  name: string;
  locator: Locator;
}

/**
 * Every named element is on screen, shown, and overlaps none of the others.
 * The signboard, dialogue, action bar and the top-right HUD buttons are checked together.
 */
async function expectLayoutClear(page: Page, items: Named[]): Promise<void> {
  const boxes: { name: string; box: Box }[] = [];
  for (const item of items) {
    await expect(item.locator, `${item.name} shown`).toBeVisible({ timeout: 10000 });
    const box = await item.locator.boundingBox();
    expect(box, `${item.name} has a box`).not.toBeNull();
    const vp = page.viewportSize()!;
    const b = box!;
    expect(b.x >= -0.5 && b.y >= -0.5 && b.x + b.width <= vp.width + 0.5 && b.y + b.height <= vp.height + 0.5, `${item.name} on screen`).toBe(true);
    boxes.push({ name: item.name, box: b });
  }
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i].box;
      const b = boxes[j].box;
      const overlap = a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
      expect(overlap, `${boxes[i].name} does not overlap ${boxes[j].name}`).toBe(false);
    }
  }
}

for (const vp of VIEWPORTS) {
  test.describe(`pot watering, ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height }, hasTouch: true, isMobile: true });

    test('tapping the planted pot offers WATER, and watering says the line, completes the quest and pays once', async ({
      page,
    }) => {
      test.setTimeout(180000);
      await enterRoom(page, potSproutSave());

      await tapRoom(page, POT.position.x, POT.position.y);
      const water = waterButton(page);
      await expect(water).toBeVisible({ timeout: 30000 });

      // The Water button is a primary touch target: at least 44x44 CSS px.
      const waterBox = await water.boundingBox();
      expect(waterBox!.width).toBeGreaterThanOrEqual(44);
      expect(waterBox!.height).toBeGreaterThanOrEqual(44);

      await water.tap();

      // The boy's line mentions watering the sprout.
      await expect(page.locator(DIALOGUE_TEXT)).toHaveText(WATER_LINE, { timeout: 10000 });

      // The saved game: the sprout is watered, the quest is paid once.
      await expect.poll(async () => (await saved(page))?.watered, { timeout: 10000 }).toBe(true);
      expect((await saved(page))!.purse).toBe(WATER_SEED_REWARD);

      // The journey log shows the water-seed quest done, and the backpack shows the coins.
      expect(await waterQuestStatus(page)).toBe('done');
      expect(await purseShown(page)).toBe(WATER_SEED_REWARD);

      // Room on screen: signboard, dialogue, action bar and the top-right HUD buttons, none overlapping.
      await expectLayoutClear(page, [
        { name: 'room signboard', locator: page.locator(`${ROOM} [data-signboard]`) },
        { name: 'dialogue', locator: page.locator(`${ROOM} [data-region="dialogue"]`) },
        { name: 'action bar', locator: page.locator(BAR) },
        { name: 'inventory button', locator: page.locator('[data-inventory-button]') },
        { name: 'START OVER button', locator: page.locator('[data-start-over-button]') },
        { name: 'WHAT NEXT button', locator: page.locator('[data-what-next-button]') },
      ]);
    });

    test('watering again and a reload add no coins and change nothing else', async ({ page }) => {
      test.setTimeout(240000);
      await enterRoom(page, potSproutSave());

      await tapRoom(page, POT.position.x, POT.position.y);
      await expect(waterButton(page)).toBeVisible({ timeout: 30000 });
      await waterButton(page).tap();
      await expect.poll(async () => (await saved(page))?.watered, { timeout: 10000 }).toBe(true);
      const journalAfterFirst = (await saved(page))!.journal;

      // Watering again: the short repeat line, and the purse stays the same.
      await waterButton(page).tap();
      await expect(page.locator(DIALOGUE_TEXT)).toHaveText(/enough water/i, { timeout: 10000 });
      expect((await saved(page))!.purse).toBe(WATER_SEED_REWARD);
      expect((await saved(page))!.journal).toEqual(journalAfterFirst);
      expect(await purseShown(page)).toBe(WATER_SEED_REWARD);

      // After a reload: the coins are still paid once and the quest stays done.
      await reloadRoom(page);
      await tapRoom(page, POT.position.x, POT.position.y);
      await expect(waterButton(page)).toBeVisible({ timeout: 30000 });
      await waterButton(page).tap();
      await expect(page.locator(DIALOGUE_TEXT)).toHaveText(/enough water/i, { timeout: 10000 });
      expect((await saved(page))!.purse).toBe(WATER_SEED_REWARD);
      expect(await purseShown(page)).toBe(WATER_SEED_REWARD);
      expect(await waterQuestStatus(page)).toBe('done');
    });
  });
}
