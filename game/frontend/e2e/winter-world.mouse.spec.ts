import { test, expect, type Page } from '@playwright/test';
import { waitForLayoutSettled } from './settle';

// Desktop mouse: open the door, choose each world with LOOK OUTSIDE and GO OUTSIDE, walk and inspect in the
// winter world, go back in, reload, and check each step shows what is expected.
const STORAGE_KEY = 'worldseed.gameState.v1';
const START = '[data-start-screen]';
const ROOM = '[data-room-screen]';
const GARDEN = '[data-garden-screen]';
const WINTER = '[data-winter-screen]';
const WORLD_CHOICE = '[data-world-choice]';
const OUTSIDE = '[data-outside-view]';
const ROOM_CANVAS = `${ROOM} [data-region="viewport"] canvas`;
const WINTER_CANVAS = `${WINTER} [data-region="viewport"] canvas`;
const WINTER_DIALOGUE = `${WINTER} [data-region="dialogue"] [data-dialogue-text]`;
const DOOR = { x: 160, y: 170 };
const WINTER_DOOR = { x: 160, y: 95 };
const WINTER_WALK = { x: 200, y: 150 };
const WINTER_PRESENTS = { x: 275, y: 150 };
const WINTER_ROOM_ID = 'winter-room';
const WENT_BACK_IN_JOURNAL = 'Went back inside';

type Pt = { x: number; y: number };
interface Saved {
  started: boolean;
  screen: string;
  world?: string;
  position: Pt;
  journal: string[];
}

async function saved(page: Page): Promise<Saved | null> {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }, STORAGE_KEY);
}

async function clickWorld(page: Page, canvas: string, rx: number, ry: number): Promise<void> {
  await waitForLayoutSettled(page);
  const box = await page.locator(canvas).boundingBox();
  if (!box) throw new Error('canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  await page.mouse.click(box.x + box.width / 2 + (rx - 160) * zoom, box.y + box.height / 2 + (ry - 90) * zoom);
}

async function enterRoom(page: Page): Promise<void> {
  // A started save in the room with the door unlocked (the key is already taken), at the room's spawn.
  await page.goto('/');
  await page.evaluate((key) => {
    localStorage.setItem(
      key,
      JSON.stringify({
        version: 2,
        started: true,
        screen: 'room',
        position: { x: 160, y: 130 },
        facing: 'down',
        doorUnlocked: true,
        dialogueLine: '',
        looted: [],
        inventory: [],
        journal: [],
      }),
    );
  }, STORAGE_KEY);
  await page.reload();
  await waitForLayoutSettled(page);
  await expect(page.locator(START)).toHaveCount(0);
  await expect(page.locator(ROOM_CANVAS)).toBeVisible({ timeout: 15000 });
  await expect(page.locator('[data-room-viewport][data-canvas-ready="true"]')).toBeVisible({ timeout: 15000 });
}

/** Tap the cottage door in the room and wait for the door choice. */
async function openDoorChoice(page: Page): Promise<void> {
  await clickWorld(page, ROOM_CANVAS, DOOR.x, DOOR.y);
  await expect(page.locator('[data-door-choice]')).toBeVisible({ timeout: 30000 });
  await waitForLayoutSettled(page);
}

test.describe('winter world, desktop mouse', () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test('choose each world, walk and inspect in the winter world, go back in, reload', async ({ page }) => {
    test.setTimeout(240000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await enterRoom(page);

    // LOOK OUTSIDE, then CANCEL: the room stays and no world opens
    await openDoorChoice(page);
    await page.locator('[data-door-choice] [data-action="look"]').click();
    await expect(page.locator(WORLD_CHOICE)).toBeVisible();
    await expect(page.locator(`${WORLD_CHOICE} [data-action="cancel"]`)).toBeVisible();
    await page.locator(`${WORLD_CHOICE} [data-action="cancel"]`).click();
    await expect(page.locator(WORLD_CHOICE)).toBeHidden();
    await expect(page.locator(ROOM)).toBeVisible();
    await expect(page.locator(OUTSIDE)).toHaveCount(0);

    // LOOK OUTSIDE, the home garden: the outside view shows it, BACK returns to the room
    await openDoorChoice(page);
    await page.locator('[data-door-choice] [data-action="look"]').click();
    await expect(page.locator(WORLD_CHOICE)).toBeVisible();
    await page.locator(`${WORLD_CHOICE} [data-action="garden"]`).click();
    await expect(page.locator(WORLD_CHOICE)).toBeHidden();
    await expect(page.locator(GARDEN)).toBeVisible({ timeout: 15000 });
    await expect(page.locator(`${GARDEN} [data-action="back"]`)).toBeVisible();
    await waitForLayoutSettled(page);
    await page.locator(`${GARDEN} [data-action="back"]`).click();
    await expect(page.locator(GARDEN)).toHaveCount(0);
    await expect(page.locator(ROOM)).toBeVisible();

    // LOOK OUTSIDE, the winter festival: the outside view shows it, BACK returns to the room
    await openDoorChoice(page);
    await page.locator('[data-door-choice] [data-action="look"]').click();
    await expect(page.locator(WORLD_CHOICE)).toBeVisible();
    await page.locator(`${WORLD_CHOICE} [data-action="winter"]`).click();
    await expect(page.locator(WORLD_CHOICE)).toBeHidden();
    await expect(page.locator(OUTSIDE)).toBeVisible({ timeout: 15000 });
    await waitForLayoutSettled(page);
    await page.locator(`${OUTSIDE} [data-action="back"]`).click();
    await expect(page.locator(OUTSIDE)).toHaveCount(0);
    await expect(page.locator(ROOM)).toBeVisible();

    // GO OUTSIDE, the winter festival: the walkable winter screen opens
    await openDoorChoice(page);
    await page.locator('[data-door-choice] [data-action="go"]').click();
    await expect(page.locator(WORLD_CHOICE)).toBeVisible();
    await page.locator(`${WORLD_CHOICE} [data-action="winter"]`).click();
    await expect(page.locator(WINTER)).toBeVisible({ timeout: 15000 });
    await expect(page.locator(WINTER_CANVAS)).toBeVisible();
    await expect(page.locator(ROOM)).toHaveCount(0);
    await expect.poll(async () => (await saved(page))?.world).toBe(WINTER_ROOM_ID);
    await waitForLayoutSettled(page);

    // walk in the winter world
    const start = (await saved(page))!.position;
    await clickWorld(page, WINTER_CANVAS, WINTER_WALK.x, WINTER_WALK.y);
    await expect
      .poll(async () => {
        const p = (await saved(page))?.position;
        return p ? Math.hypot(p.x - start.x, p.y - start.y) : 0;
      }, { timeout: 20000 })
      .toBeGreaterThan(20);

    // inspect an object: the boy says what it is
    await clickWorld(page, WINTER_CANVAS, WINTER_PRESENTS.x, WINTER_PRESENTS.y);
    await expect(page.locator(WINTER_DIALOGUE)).toHaveText(/wrapped presents/i, { timeout: 30000 });

    // reload on the winter screen: the same screen comes back
    await page.reload();
    await waitForLayoutSettled(page);
    await expect(page.locator(WINTER)).toBeVisible({ timeout: 15000 });
    await expect(page.locator(START)).toHaveCount(0);
    await waitForLayoutSettled(page);

    // go back in through the cottage door
    await clickWorld(page, WINTER_CANVAS, WINTER_DOOR.x, WINTER_DOOR.y);
    await expect(page.locator(ROOM)).toBeVisible({ timeout: 30000 });
    await expect(page.locator(WINTER)).toHaveCount(0);
    await expect.poll(async () => (await saved(page))?.journal.includes(WENT_BACK_IN_JOURNAL)).toBe(true);

    // reload in the room: the room comes back, with no start screen and no garden or winter screen
    await page.reload();
    await waitForLayoutSettled(page);
    await expect(page.locator(ROOM)).toBeVisible({ timeout: 15000 });
    await expect(page.locator(START)).toHaveCount(0);
    await expect(page.locator(GARDEN)).toHaveCount(0);
    await expect(page.locator(WINTER)).toHaveCount(0);
    await expect(page.locator(WORLD_CHOICE)).toBeHidden();

    expect(errors, errors.join('\n')).toEqual([]);
  });
});
