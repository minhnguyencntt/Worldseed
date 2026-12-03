import { test, expect, type Page } from '@playwright/test';
import { COTTAGE_DOOR_NAME, VILLAGE_GATE_NAME, WINTER_GATE_NAME } from '../src/ui/exitLabels';
import { villageRoom } from '../src/room/rooms/villageRoom';
import { winterRoom } from '../src/room/rooms/winterRoom';
import { waitForLayoutSettled } from './settle';

// The exit journey, by mouse on a desktop and by touch on a phone: from a saved game in the winter garden,
// tap the path in front of the cottage and stay outside, tap the drawn gate to reach the village, tap the
// village's Winter Gate to come back, then tap the drawn cottage door to enter the room. Each exit's name
// label is checked as it is used.
const STORAGE_KEY = 'worldseed.gameState.v1';
const ROOM = '[data-room-screen]';
const WINTER = '[data-winter-screen]';
const VILLAGE = '[data-village-screen]';
const WINTER_CANVAS = `${WINTER} [data-region="viewport"] canvas`;
const VILLAGE_CANVAS = `${VILLAGE} [data-region="viewport"] canvas`;
const WINTER_LABEL = `${WINTER} [data-exit-label]`;
const VILLAGE_LABEL = `${VILLAGE} [data-exit-label]`;
const WENT_BACK_IN_JOURNAL = 'Went back inside';

/** The cottage door: the winter room's door object. */
const DOOR = winterRoom.objects.find((o) => o.id === 'door')!.position;
/** The path in front of the cottage: 25 below the door, clear of the door's hit area and the wall base. */
const PATH = { x: DOOR.x, y: DOOR.y + 25 };
/** The drawn gate of the winter garden (x 144-176, y 160-180 in the art): its centre. */
const GATE = { x: 160, y: 170 };
/** The village's Winter Gate: the village room's winter-gate object. */
const VILLAGE_GATE = villageRoom.objects.find((o) => o.id === 'winter-gate')!.position;
const WINTER_SPAWN = winterRoom.spawn ?? { x: 160, y: 150 };

type Pt = { x: number; y: number };
type Size = { width: number; height: number };
type Tap = (page: Page, canvas: string, size: Size, pt: Pt) => Promise<void>;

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

/** The client point of a room point on the displayed canvas, scaled as the scenes scale it. */
async function clientPoint(page: Page, canvas: string, size: Size, pt: Pt): Promise<Pt> {
  await waitForLayoutSettled(page);
  const box = await page.locator(canvas).boundingBox();
  if (!box) throw new Error('canvas has no box');
  const fit = Math.min(box.width / size.width, box.height / size.height);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  return {
    x: box.x + box.width / 2 + (pt.x - size.width / 2) * zoom,
    y: box.y + box.height / 2 + (pt.y - size.height / 2) * zoom,
  };
}

const tapByMouse: Tap = async (page, canvas, size, pt) => {
  const p = await clientPoint(page, canvas, size, pt);
  await page.mouse.click(p.x, p.y);
};

const tapByTouch: Tap = async (page, canvas, size, pt) => {
  const p = await clientPoint(page, canvas, size, pt);
  await page.touchscreen.tap(p.x, p.y);
};

/** A started save in the winter garden, the boy at the winter spawn, the way out of the cottage open. */
async function enterWinterGarden(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate(
    ({ key, spawn }) => {
      localStorage.setItem(
        key,
        JSON.stringify({
          version: 2,
          started: true,
          screen: 'garden',
          world: 'winter-room',
          position: spawn,
          facing: 'down',
          doorUnlocked: true,
          dialogueLine: '',
          looted: [],
          inventory: [],
          journal: [],
        }),
      );
    },
    { key: STORAGE_KEY, spawn: WINTER_SPAWN },
  );
  await page.reload();
  await waitForLayoutSettled(page);
  await expect(page.locator(WINTER)).toBeVisible({ timeout: 15000 });
  await expect(page.locator(WINTER_CANVAS)).toBeVisible();
  await waitForLayoutSettled(page);
}

/** Plays the whole exit journey with the given way of tapping. */
async function playExitJourney(page: Page, tap: Tap): Promise<void> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const winterSize = { width: winterRoom.width, height: winterRoom.height };
  const villageSize = { width: villageRoom.width, height: villageRoom.height };

  await enterWinterGarden(page);

  // 1. the path in front of the cottage: the boy walks there and stays in the winter garden
  await tap(page, WINTER_CANVAS, winterSize, PATH);
  // The saved spot changes only once the boy has arrived and stands still.
  await expect
    .poll(async () => {
      const p = (await saved(page))?.position;
      return p ? p.x !== WINTER_SPAWN.x || p.y !== WINTER_SPAWN.y : false;
    }, { timeout: 20000 })
    .toBe(true);
  await waitForLayoutSettled(page);
  await expect(page.locator(WINTER)).toBeVisible();
  await expect(page.locator(ROOM)).toHaveCount(0);
  await expect(page.locator(WINTER_LABEL)).toBeHidden();
  await expect.poll(async () => (await saved(page))?.world).toBe('winter-room');
  await expect.poll(async () => (await saved(page))?.journal.includes(WENT_BACK_IN_JOURNAL)).toBe(false);

  // 2. the drawn gate: its name shows, and the village opens
  await tap(page, WINTER_CANVAS, winterSize, GATE);
  await expect(page.locator(WINTER_LABEL)).toHaveText(VILLAGE_GATE_NAME);
  await expect(page.locator(WINTER_LABEL)).toBeVisible();
  await expect(page.locator(VILLAGE)).toBeVisible({ timeout: 30000 });
  await expect(page.locator(WINTER)).toHaveCount(0);
  await waitForLayoutSettled(page);

  // 3. the village's Winter Gate: its name shows, and the winter garden comes back
  await tap(page, VILLAGE_CANVAS, villageSize, VILLAGE_GATE);
  await expect(page.locator(VILLAGE_LABEL)).toHaveText(WINTER_GATE_NAME);
  await expect(page.locator(VILLAGE_LABEL)).toBeVisible();
  await expect(page.locator(WINTER)).toBeVisible({ timeout: 30000 });
  await expect(page.locator(VILLAGE)).toHaveCount(0);
  await waitForLayoutSettled(page);

  // 4. the drawn cottage door: its name shows, and the boy enters the room
  await tap(page, WINTER_CANVAS, winterSize, DOOR);
  await expect(page.locator(WINTER_LABEL)).toHaveText(COTTAGE_DOOR_NAME);
  await expect(page.locator(WINTER_LABEL)).toBeVisible();
  await expect(page.locator(ROOM)).toBeVisible({ timeout: 30000 });
  await expect(page.locator(WINTER)).toHaveCount(0);
  await expect.poll(async () => (await saved(page))?.journal.includes(WENT_BACK_IN_JOURNAL)).toBe(true);

  expect(errors, errors.join('\n')).toEqual([]);
}

test.describe('exit journey, desktop mouse', () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test('path, gate, Winter Gate and cottage door by mouse', async ({ page }) => {
    test.setTimeout(240000);
    await playExitJourney(page, tapByMouse);
  });
});

test.describe('exit journey, phone touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('path, gate, Winter Gate and cottage door by touch', async ({ page }) => {
    test.setTimeout(240000);
    await playExitJourney(page, tapByTouch);
  });
});
