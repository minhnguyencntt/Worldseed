import { test, expect, type Locator, type Page } from '@playwright/test';
import { villageRoom } from '../src/room/rooms/villageRoom';
import { winterRoom } from '../src/room/rooms/winterRoom';
import { waitForLayoutSettled } from './settle';

// The village's right-hand Winter Gate, by touch on a phone: a tap on the middle, a visible edge or the
// name label of the gate walks the boy to the gate (when he is not there yet) and opens the winter garden.
// A reload keeps the player in the winter garden, the winter garden's gate opens the village again, and
// open village ground or a shop stall still keeps the boy in the village.
const STORAGE_KEY = 'worldseed.gameState.v1';
const VILLAGE = '[data-village-screen]';
const VILLAGE_CANVAS = `${VILLAGE} [data-village-viewport] canvas`;
const VILLAGE_LABEL = `${VILLAGE} [data-exit-label]`;
const WINTER = '[data-winter-screen]';
const WINTER_CANVAS = `${WINTER} [data-region="viewport"] canvas`;
const WINTER_LABEL = `${WINTER} [data-exit-label]`;
const SHOP = '[data-shop-dialog]';
const WENT_BACK_IN_JOURNAL = 'Went back inside';

type Pt = { x: number; y: number };
type Size = { width: number; height: number };

/** The drawn right-hand gate of the village, in room pixels: about x 264-300, y 110-150 in the art. */
const GATE = { x: 282, y: 130 };
/** Points just inside each visible edge of the drawn gate. */
const GATE_EDGES: Record<'left' | 'right' | 'top' | 'bottom', Pt> = {
  left: { x: 266, y: 130 },
  right: { x: 298, y: 130 },
  top: { x: 282, y: 113 },
  bottom: { x: 282, y: 147 },
};
/** Open village ground between the well and the gate: the boy walks there and stays in the village. */
const OPEN_GROUND = { x: 160, y: 150 };
/** Ground in front of the gate: the boy walks there and stands by the gate without going through it. */
const GATE_FRONT = { x: 282, y: 166 };
/** The skates and sleds stall's tap point, in the village. */
const SKATES_STALL = { x: 250, y: 70 };
/** The winter garden's gate, in its room pixels. */
const WINTER_GATE = { x: 160, y: 170 };
const WINTER_SPAWN = winterRoom.spawn ?? { x: 160, y: 150 };

const VILLAGE_SIZE: Size = { width: villageRoom.width, height: villageRoom.height };
const WINTER_SIZE: Size = { width: winterRoom.width, height: winterRoom.height };

/**
 * The touch devices the gate must work on. At 568x320 the village canvas runs under the WALK and SHELL
 * action zone, and the winter garden's gate sits under the dialogue box, so those landscape cases need the
 * layout fixed before they can pass.
 */
const PHONES: { name: string; width: number; height: number }[] = [
  { name: '390x844 portrait', width: 390, height: 844 },
  { name: '320x568 small portrait', width: 320, height: 568 },
  { name: '568x320 landscape', width: 568, height: 320 },
];

interface Saved {
  started: boolean;
  screen: string;
  world?: string;
  journal: string[];
}

async function saved(page: Page): Promise<Saved | null> {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }, STORAGE_KEY);
}

/** A started save on the village screen, reached by reloading it (never through 'Start adventure'). */
async function seedVillage(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate(
    ({ key, spawn }) => {
      localStorage.setItem(
        key,
        JSON.stringify({
          version: 2,
          started: true,
          screen: 'village',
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
    { key: STORAGE_KEY, spawn: villageRoom.spawn! },
  );
  await page.reload();
  await waitForLayoutSettled(page);
  await expect(page.locator(VILLAGE)).toBeVisible({ timeout: 15000 });
  await waitForLayoutSettled(page);
}

/** A started save in the winter garden, the boy at its spawn, the way to the village open. */
async function seedWinterGarden(page: Page): Promise<void> {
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
  await waitForLayoutSettled(page);
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** A client point for a room point on the canvas, scaled as the scene scales it, kept inside the viewport. */
async function clientPoint(page: Page, canvas: string, size: Size, pt: Pt): Promise<Pt> {
  await waitForLayoutSettled(page);
  const box = await page.locator(canvas).boundingBox();
  if (!box) throw new Error(`${canvas} has no box`);
  const fit = Math.min(box.width / size.width, box.height / size.height);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  const view = page.viewportSize()!;
  return {
    x: clamp(box.x + box.width / 2 + (pt.x - size.width / 2) * zoom, 0, view.width - 1),
    y: clamp(box.y + box.height / 2 + (pt.y - size.height / 2) * zoom, 0, view.height - 1),
  };
}

/** A real touch tap on a room point of a canvas. */
async function tapRoom(page: Page, canvas: string, size: Size, pt: Pt): Promise<void> {
  const p = await clientPoint(page, canvas, size, pt);
  await page.touchscreen.tap(p.x, p.y);
}

/** A real touch tap on the centre of a visible element, kept inside the viewport. */
async function tapElement(page: Page, target: Locator): Promise<void> {
  await waitForLayoutSettled(page);
  const box = await target.boundingBox();
  if (!box) throw new Error('element has no box');
  const view = page.viewportSize()!;
  await page.touchscreen.tap(
    clamp(box.x + box.width / 2, 0, view.width - 1),
    clamp(box.y + box.height / 2, 0, view.height - 1),
  );
}

async function expectWinterGarden(page: Page): Promise<void> {
  await expect(page.locator(WINTER)).toBeVisible({ timeout: 20000 });
  await expect(page.locator(VILLAGE)).toHaveCount(0);
  await waitForLayoutSettled(page);
}

async function expectVillage(page: Page): Promise<void> {
  await expect(page.locator(VILLAGE)).toBeVisible({ timeout: 20000 });
  await expect(page.locator(WINTER)).toHaveCount(0);
  await waitForLayoutSettled(page);
}

for (const phone of PHONES) {
  test.describe(`village Winter Gate, touch, ${phone.name}`, () => {
    test.use({ viewport: { width: phone.width, height: phone.height }, hasTouch: true, isMobile: true });

    test('the middle of the gate: the boy walks there and the winter garden opens', async ({ page }) => {
      test.setTimeout(120000);
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await seedVillage(page);

      await tapRoom(page, VILLAGE_CANVAS, VILLAGE_SIZE, GATE);
      await expectWinterGarden(page);

      expect(errors, errors.join('\n')).toEqual([]);
    });

    test('a visible edge of the gate opens the winter garden', async ({ page }) => {
      test.setTimeout(240000);
      for (const [edge, pt] of Object.entries(GATE_EDGES)) {
        await seedVillage(page);
        await tapRoom(page, VILLAGE_CANVAS, VILLAGE_SIZE, pt);
        await expect(page.locator(WINTER), `${edge} edge opens the winter garden`).toBeVisible({ timeout: 20000 });
      }
    });

    test('the gate label shows its name, and tapping the label opens the winter garden', async ({ page }) => {
      test.setTimeout(120000);
      await seedVillage(page);

      await tapRoom(page, VILLAGE_CANVAS, VILLAGE_SIZE, GATE);
      const label = page.locator(VILLAGE_LABEL);
      await expect(label).toHaveText('Winter Gate');
      await expect(label).toBeVisible();

      await tapElement(page, label);
      await expectWinterGarden(page);
    });

    test('standing at the gate, repeated taps on it open the winter garden', async ({ page }) => {
      test.setTimeout(180000);
      await seedVillage(page);

      // walk to the ground in front of the gate, not through it, and let him stand there
      await tapRoom(page, VILLAGE_CANVAS, VILLAGE_SIZE, GATE_FRONT);
      await expect(page.locator(VILLAGE)).toBeVisible();
      await page.waitForTimeout(5000);
      await expectVillage(page);

      // the first tap ends on the winter garden; further taps must not leave the page in a broken state
      for (let i = 0; i < 3; i++) {
        await tapRoom(page, VILLAGE_CANVAS, VILLAGE_SIZE, GATE);
        const opened = await page
          .locator(WINTER)
          .waitFor({ state: 'visible', timeout: 1500 })
          .then(() => true, () => false);
        if (opened) break;
      }
      await expectWinterGarden(page);
    });

    test('after the return, a reload keeps the player in the winter garden', async ({ page }) => {
      test.setTimeout(120000);
      await seedVillage(page);
      await tapRoom(page, VILLAGE_CANVAS, VILLAGE_SIZE, GATE);
      await expectWinterGarden(page);
      await expect.poll(async () => (await saved(page))?.screen).toBe('garden');
      await expect.poll(async () => (await saved(page))?.world).toBe('winter-room');
      await expect.poll(async () => (await saved(page))?.journal.includes(WENT_BACK_IN_JOURNAL)).toBe(false);

      await page.reload();
      await waitForLayoutSettled(page);
      await expect(page.locator(WINTER)).toBeVisible({ timeout: 20000 });
      await expect(page.locator(VILLAGE)).toHaveCount(0);
    });

    test("the winter garden's gate opens the village again", async ({ page }) => {
      test.setTimeout(120000);
      await seedWinterGarden(page);

      await tapRoom(page, WINTER_CANVAS, WINTER_SIZE, WINTER_GATE);
      await expect(page.locator(WINTER_LABEL)).toHaveText('Village gate');
      await expectVillage(page);
    });

    test('open village ground and a shop stall keep the boy in the village', async ({ page }) => {
      test.setTimeout(120000);
      await seedVillage(page);

      await tapRoom(page, VILLAGE_CANVAS, VILLAGE_SIZE, OPEN_GROUND);
      await page.waitForTimeout(4000);
      await expectVillage(page);

      await tapRoom(page, VILLAGE_CANVAS, VILLAGE_SIZE, SKATES_STALL);
      await expect(page.locator(SHOP)).toBeVisible({ timeout: 15000 });
      await expect(page.locator(VILLAGE)).toBeVisible();
      await expect(page.locator(WINTER)).toHaveCount(0);
    });
  });
}
