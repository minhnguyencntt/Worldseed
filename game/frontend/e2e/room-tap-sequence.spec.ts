import { test, expect, devices, type Page } from '@playwright/test';
import { boysRoom } from '../src/room/rooms/boysRoom';
import { waitForLayoutSettled } from './settle';

// Regression: tapping room objects one after another (and a second object mid-walk) on a touch phone. Each
// tap ends with the last tapped object's own dialogue line and a non-empty action menu, with no reload between taps.
// At 320x568 and 568x320 the room signboard stays clear of the HUD button row.
const STORAGE_KEY = 'worldseed.gameState.v1';
const ROOM = '[data-room-screen]';
const CANVAS = `${ROOM} [data-region="viewport"] canvas`;
const BAR = `${ROOM} [data-action-bar]`;
const DIALOGUE = `${ROOM} [data-region="dialogue"]`;
const SIGNBOARD = '[data-signboard]';
const HUD_BUTTONS = '.hud-button';
const object = (id: string) => boysRoom.objects.find((o) => o.id === id)!;

type Pt = { x: number; y: number };

// A started save in the boy's room, with every field loadState expects, so the room mounts with no Start click.
const SEED = {
  version: 2,
  started: true,
  world: boysRoom.id,
  screen: 'room',
  position: { x: 160, y: 130 },
  facing: 'down',
  doorUnlocked: false,
  dialogueLine: '',
  looted: [],
  lookedUnder: [],
  opened: [],
  inventory: [],
  purse: 0,
  journal: [],
  patch: 'empty',
  pot: 'empty',
  backpackOpened: false,
  watered: false,
  askedAboutRoad: false,
  weatherTurn: 0,
  mapMarkFollowed: false,
  questsPaid: [],
};

async function enterSeededRoom(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate(
    ({ key, seed }) => {
      localStorage.clear();
      localStorage.setItem(key, JSON.stringify(seed));
    },
    { key: STORAGE_KEY, seed: SEED },
  );
  await page.reload();
  await waitForLayoutSettled(page);
  await expect(page.locator('[data-room-viewport][data-canvas-ready="true"]')).toBeVisible({ timeout: 15000 });
  await waitForLayoutSettled(page);
}

async function zoomOf(page: Page): Promise<number> {
  const box = await page.locator(CANVAS).boundingBox();
  if (!box) throw new Error('room canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  return fit >= 1 ? Math.floor(fit) : fit;
}

/** Client point of a room point, clamped into the visible viewport so it never lands off screen. */
async function toClient(page: Page, rx: number, ry: number): Promise<Pt> {
  await waitForLayoutSettled(page);
  const box = await page.locator(CANVAS).boundingBox();
  if (!box) throw new Error('room canvas has no box');
  const zoom = await zoomOf(page);
  const vp = page.viewportSize()!;
  const x = box.x + box.width / 2 + (rx - 160) * zoom;
  const y = box.y + box.height / 2 + (ry - 90) * zoom;
  return {
    x: Math.min(Math.max(x, 0), vp.width - 1),
    y: Math.min(Math.max(y, 0), vp.height - 1),
  };
}

/**
 * One real touch on a room object. The dialogue types its line and the action menu grows, so the scene column
 * can scroll and move the canvas for a moment. On a short phone the canvas can also scroll under the header,
 * and a player would scroll it back. So the point is measured only once the canvas box has stayed the same
 * across several checks (about half a second), its hit target is the canvas, and then it is tapped.
 */
/** The client point of a room object, once the canvas is stable and under the point. */
async function pointOf(page: Page, id: string): Promise<Pt> {
  const o = object(id);
  let p: Pt | null = null;
  let lastBox = '';
  let sameFor = 0;
  await expect
    .poll(
      async () => {
        const c = await toClient(page, o.position.x, o.position.y);
        const box = JSON.stringify(await page.locator(CANVAS).boundingBox());
        const hit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, c);
        if (hit !== 'CANVAS') {
          // Scroll the scene column so the point sits in its visible middle, as a player's drag would.
          await page.evaluate((y) => {
            const scene = document.querySelector<HTMLElement>('[data-room-screen] .room__scene');
            if (!scene) return;
            const r = scene.getBoundingClientRect();
            scene.scrollTop += y - (r.top + r.height / 2);
          }, c.y);
          lastBox = '';
          sameFor = 0;
          return false;
        }
        sameFor = box === lastBox ? sameFor + 1 : 0;
        lastBox = box;
        const stable = sameFor >= 3;
        if (stable) p = c;
        return stable;
      },
      { message: `the point for ${id} must reach the canvas and stay put`, timeout: 20000, intervals: [150] },
    )
    .toBe(true);
  return p!;
}

async function tapObject(page: Page, id: string): Promise<void> {
  const p = await pointOf(page, id);
  await page.touchscreen.tap(p.x, p.y);
}

async function clickObject(page: Page, id: string): Promise<void> {
  const p = await pointOf(page, id);
  await page.mouse.click(p.x, p.y);
}

/** The boy's saved position: the walk's end is saved once he is idle. */
async function savedBoy(page: Page): Promise<Pt> {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).position as Pt, STORAGE_KEY);
}

/** The last tapped object ends with its own line in the dialogue panel and a non-empty action menu. */
async function expectEndsWith(page: Page, id: string): Promise<void> {
  await expect(page.locator(DIALOGUE)).toContainText(object(id).inspect, { timeout: 30000 });
  const buttons = page.locator(`${BAR} button`);
  await expect(buttons.first()).toBeVisible({ timeout: 30000 });
  expect(await buttons.count(), `${id} has a non-empty action menu`).toBeGreaterThan(0);
}

test.describe('tapping room objects one after another on a touch phone', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    userAgent: devices['Pixel 7'].userAgent,
    deviceScaleFactor: 2,
  });

  test('the table, then the bed, then the flower pot, without reloading: each ends with its own line and menu', async ({
    page,
  }) => {
    test.setTimeout(120000);
    await enterSeededRoom(page);
    for (const id of ['table', 'bed', 'pot']) {
      await tapObject(page, id);
      await expectEndsWith(page, id);
    }
    // The last tap wins: the table's line is gone once the pot is the last tapped object.
    await expect(page.locator(DIALOGUE)).not.toContainText(object('table').inspect);
  });

  test('a second object tapped mid-walk: only the second ends the walk, with its own line and menu', async ({ page }) => {
    test.setTimeout(120000);
    await enterSeededRoom(page);
    await tapObject(page, 'table');
    // The table is still some distance away, so the boy is mid-walk when the bed is tapped.
    await tapObject(page, 'bed');
    await expectEndsWith(page, 'bed');
    await expect(page.locator(DIALOGUE)).not.toContainText(object('table').inspect);
  });

  test('the bed tapped after the table has finished its arrival: the bed line and menu show, the table line is gone', async ({
    page,
  }) => {
    test.setTimeout(120000);
    await enterSeededRoom(page);
    await tapObject(page, 'table');
    // Wait for the table to finish: its own line and a non-empty menu are shown before the next tap.
    await expectEndsWith(page, 'table');
    await tapObject(page, 'bed');
    await expectEndsWith(page, 'bed');
    await expect(page.locator(DIALOGUE)).not.toContainText(object('table').inspect);
  });

  test('the pot, then the bed: the bed line and menu show, the pot line is gone', async ({ page }) => {
    test.setTimeout(120000);
    await enterSeededRoom(page);
    await tapObject(page, 'pot');
    await expectEndsWith(page, 'pot');
    await tapObject(page, 'bed');
    await expectEndsWith(page, 'bed');
    await expect(page.locator(DIALOGUE)).not.toContainText(object('pot').inspect);
  });

  test('every object tapped in turn without reloading: table, bed, pot, bookshelf, bed', async ({ page }) => {
    test.setTimeout(180000);
    await enterSeededRoom(page);
    for (const id of ['table', 'bed', 'pot', 'bookshelf', 'bed']) {
      await tapObject(page, id);
      await expectEndsWith(page, id);
    }
    // No older object's line remains once the last tap (the bed) has its own line.
    for (const id of ['table', 'pot', 'bookshelf']) {
      await expect(page.locator(DIALOGUE)).not.toContainText(object(id).inspect);
    }
  });
});

for (const size of [
  { width: 320, height: 568 },
  { width: 568, height: 320 },
]) {
  test.describe(`room tap sequence at ${size.width}x${size.height}`, () => {
    test.use({
      viewport: size,
      hasTouch: true,
      isMobile: true,
      userAgent: devices['Pixel 7'].userAgent,
      deviceScaleFactor: 2,
    });

    test('after the table, bed, pot, bookshelf and bed taps the signboard does not overlap the HUD button row', async ({
      page,
    }) => {
      test.setTimeout(180000);
      await enterSeededRoom(page);
      for (const id of ['table', 'bed', 'pot', 'bookshelf', 'bed']) {
        await tapObject(page, id);
        await expectEndsWith(page, id);
      }
      await waitForLayoutSettled(page);

      const geo = await page.evaluate(
        ({ signboard, hud }) => {
          const box = (el: Element) => {
            const r = el.getBoundingClientRect();
            return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
          };
          const sb = document.querySelector(signboard);
          return {
            signboard: sb ? box(sb) : null,
            hud: Array.from(document.querySelectorAll(hud)).map((el) => box(el)),
          };
        },
        { signboard: SIGNBOARD, hud: HUD_BUTTONS },
      );

      expect(geo.signboard, 'signboard found').not.toBeNull();
      expect(geo.hud.length, 'HUD button row found').toBeGreaterThanOrEqual(2);
      const sb = geo.signboard!;
      for (const [i, b] of geo.hud.entries()) {
        const overlaps = sb.left < b.right && b.left < sb.right && sb.top < b.bottom && b.top < sb.bottom;
        expect(overlaps, `signboard must not overlap HUD button ${i}`).toBe(false);
      }
    });
  });
}

// Table or pot, then the bed, by touch and by mouse, at the two small viewports. The bed line and a non-empty
// bed menu show, and the saved boy stands beside the bed (within three cells, the reach RoomScene uses).
const BESIDE_REACH = 30;

for (const size of [
  { width: 320, height: 568 },
  { width: 568, height: 320 },
]) {
  for (const first of ['table', 'pot'] as const) {
    for (const mode of ['touch', 'mouse'] as const) {
      test.describe(`${first} then bed by ${mode} at ${size.width}x${size.height}`, () => {
        test.use({
          viewport: size,
          hasTouch: true,
          isMobile: mode === 'touch',
          userAgent: mode === 'touch' ? devices['Pixel 7'].userAgent : undefined,
          deviceScaleFactor: 2,
        });

        test(`the ${first}, then the bed: the bed line, a non-empty bed menu, and the boy beside the bed`, async ({
          page,
        }) => {
          test.setTimeout(120000);
          await enterSeededRoom(page);
          const tap = mode === 'touch' ? tapObject : clickObject;
          await tap(page, first);
          await expectEndsWith(page, first);
          await tap(page, 'bed');
          await expect(page.locator(DIALOGUE)).toContainText(object('bed').inspect, { timeout: 30000 });
          await expect(page.locator(BAR).getByRole('button').first()).toBeVisible({ timeout: 30000 });
          expect(await page.locator(BAR).getByRole('button').count(), 'bed menu is not empty').toBeGreaterThan(0);
          const bed = object('bed');
          await expect
            .poll(
              async () => {
                const b = await savedBoy(page);
                return Math.hypot(b.x - bed.position.x, b.y - bed.position.y);
              },
              { message: 'the boy stands beside the bed', timeout: 30000 },
            )
            .toBeLessThanOrEqual(BESIDE_REACH);
        });
      });
    }
  }
}
