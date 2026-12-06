import { test, expect, devices, type Page } from '@playwright/test';
import { boysRoom } from '../src/room/rooms/boysRoom';
import { waitForLayoutSettled } from './settle';

// Room taps on a touch phone: the tapped object is the one that ends the walk, with its action menu and its own
// dialogue line. A later tap replaces an earlier pending tap. The signboard stays clear of the HUD button row.
const STORAGE_KEY = 'worldseed.gameState.v1';
const ROOM = '[data-room-screen]';
const CANVAS = `${ROOM} [data-region="viewport"] canvas`;
const BAR = `${ROOM} [data-action-bar]`;
const DIALOGUE = `${ROOM} [data-region="dialogue"]`;
const SIGNBOARD = '[data-signboard]';
const HUD_BUTTONS = '.hud-button';
const DOOR = boysRoom.objects.find((o) => o.id === 'door')!;
const OBJECTS = boysRoom.objects.filter((o) => o.id !== 'door');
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
 * One real touch on a room point. The dialogue types its line and the action menu grows, so the scene column can
 * scroll and move the canvas for a moment. On a short phone the point can also sit under the scrolled-off part
 * of the scene, and a player would scroll it into view. So the point is measured only once the canvas box has
 * stayed the same across several checks and its hit target is the canvas, and then it is tapped.
 */
async function tapRoom(page: Page, rx: number, ry: number): Promise<void> {
  let p: Pt | null = null;
  let lastBox = '';
  let sameFor = 0;
  await expect
    .poll(
      async () => {
        const c = await toClient(page, rx, ry);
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
      { message: `the point (${rx},${ry}) must reach the canvas and stay put`, timeout: 20000, intervals: [150] },
    )
    .toBe(true);
  await page.touchscreen.tap(p!.x, p!.y);
}

async function tapObject(page: Page, id: string): Promise<void> {
  const o = object(id);
  await tapRoom(page, o.position.x, o.position.y);
}

/** The line shown in the dialogue panel, as text. */
async function lineText(page: Page): Promise<string> {
  return (await page.locator(DIALOGUE).textContent()) ?? '';
}

async function expectLineAbout(page: Page, id: string): Promise<void> {
  await expect(page.locator(DIALOGUE)).toContainText(object(id).inspect, { timeout: 30000 });
  await expect(page.locator(`${BAR} [data-action="inspect"]`)).toBeVisible({ timeout: 30000 });
}

test.describe('room taps on a touch phone', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    userAgent: devices['Pixel 7'].userAgent,
    deviceScaleFactor: 2,
  });

  test('every object in turn, without reloading, ends with its own line and action menu', async ({ page }) => {
    test.setTimeout(180000);
    await enterSeededRoom(page);
    let previous: string | undefined;
    for (const o of OBJECTS) {
      await tapObject(page, o.id);
      await expectLineAbout(page, o.id);
      if (previous) expect(await lineText(page), `after ${o.id}, no ${previous} text remains`).not.toContain(object(previous).inspect);
      previous = o.id;
    }
  });

  test('the flower pot, then the bed: the bed line and menu replace the pot line', async ({ page }) => {
    test.setTimeout(90000);
    await enterSeededRoom(page);
    await tapObject(page, 'pot');
    await expectLineAbout(page, 'pot');
    await tapObject(page, 'bed');
    await expectLineAbout(page, 'bed');
    expect(await lineText(page)).not.toContain(object('pot').inspect);
    // The bed's own menu item shows; the table's does not belong to the bed.
    await expect(page.locator(`${BAR} [data-action="look-under"]`)).toBeVisible({ timeout: 30000 });
    await expect(page.locator(`${BAR} [data-action="look-at-screen"]`)).toHaveCount(0);
  });

  test('the table from afar, then the table again while the boy stands next to it', async ({ page }) => {
    test.setTimeout(90000);
    await enterSeededRoom(page);
    await tapObject(page, 'bed');
    await expectLineAbout(page, 'bed');
    await tapObject(page, 'table');
    await expectLineAbout(page, 'table');
    await expect(page.locator(`${BAR} [data-action="look-at-screen"]`)).toBeVisible({ timeout: 30000 });
    // Already adjacent: tapping the table again ends with the table's line and menu, not the bed's.
    await tapObject(page, 'table');
    await expectLineAbout(page, 'table');
    await expect(page.locator(`${BAR} [data-action="look-under"]`)).toHaveCount(0);
  });

  test('a second object tapped while the boy still walks to the first: only the second ends the walk', async ({ page }) => {
    test.setTimeout(90000);
    await enterSeededRoom(page);
    await tapObject(page, 'table');
    // The table is about 80 room px away: the boy is still walking to it when the bed is tapped.
    await page.waitForTimeout(300);
    await tapObject(page, 'bed');
    await expectLineAbout(page, 'bed');
    // Give the first walk time to finish if it were still pending: its line and menu must never appear.
    await page.waitForTimeout(2500);
    await expect(page.locator(DIALOGUE)).toContainText(object('bed').inspect);
    expect(await lineText(page)).not.toContain(object('table').inspect);
    await expect(page.locator(`${BAR} [data-action="look-at-screen"]`)).toHaveCount(0);
    await expect(page.locator(`${BAR} [data-action="look-under"]`)).toBeVisible();
  });
});

for (const size of [
  { width: 320, height: 568 },
  { width: 568, height: 320 },
]) {
  test.describe(`room with the action menu at ${size.width}x${size.height}`, () => {
    test.use({
      viewport: size,
      hasTouch: true,
      isMobile: true,
      userAgent: devices['Pixel 7'].userAgent,
      deviceScaleFactor: 2,
    });

    // The table line is the longest object line, so it is the worst case for the dialogue box; the bed stays as the
    // second line to check.
    for (const id of ['table', 'bed'] as const) {
    test(`the signboard stays on screen and clear of the HUD button row with the ${id} line and menu showing`, async ({ page }) => {
      test.setTimeout(90000);
      await enterSeededRoom(page);
      await tapObject(page, id);
      // The menu first, then the geometry, then the line: a missing line never hides a layout result.
      await expect(page.locator(`${BAR} [data-action="${id === 'table' ? 'look-at-screen' : 'look-under'}"]`)).toBeVisible({ timeout: 30000 });
      await waitForLayoutSettled(page);

      const geo = await page.evaluate(
        ({ signboard, hud, dialogue, bar }) => {
          const box = (el: Element) => {
            const r = el.getBoundingClientRect();
            return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height };
          };
          const sb = document.querySelector(signboard);
          const dl = document.querySelector(dialogue);
          const act = document.querySelector(bar);
          return {
            vw: document.documentElement.clientWidth,
            vh: window.innerHeight,
            signboard: sb ? box(sb) : null,
            dialogue: dl ? box(dl) : null,
            bar: act && !(act as HTMLElement).hidden ? box(act) : null,
            hud: Array.from(document.querySelectorAll(hud)).map((el) => box(el)),
          };
        },
        { signboard: SIGNBOARD, hud: HUD_BUTTONS, dialogue: DIALOGUE, bar: BAR },
      );

      expect(geo.signboard, 'signboard found').not.toBeNull();
      const sb = geo.signboard!;
      expect(sb.top, 'signboard not above the screen').toBeGreaterThanOrEqual(-0.5);
      expect(sb.left, 'signboard not left of the screen').toBeGreaterThanOrEqual(-0.5);
      expect(sb.bottom, 'signboard not below the screen').toBeLessThanOrEqual(geo.vh + 0.5);
      expect(sb.right, 'signboard not right of the screen').toBeLessThanOrEqual(geo.vw + 0.5);
      expect(geo.hud.length, 'HUD button row found').toBeGreaterThanOrEqual(2);
      for (const [i, b] of geo.hud.entries()) {
        const overlaps = sb.left < b.right && b.left < sb.right && sb.top < b.bottom && b.top < sb.bottom;
        expect(overlaps, `signboard must not overlap HUD button ${i}`).toBe(false);
      }
      expect(geo.dialogue, 'dialogue found').not.toBeNull();
      expect(geo.bar, 'action menu showing').not.toBeNull();
      const dl = geo.dialogue!;
      expect(dl.bottom, 'dialogue line within the screen').toBeLessThanOrEqual(geo.vh + 0.5);
      expect(dl.top, 'dialogue line not above the screen').toBeGreaterThanOrEqual(-0.5);
      // The line itself: this object's own description.
      await expectLineAbout(page, id);
      // The dialogue box and the action menu do not overlap.
      if (geo.bar) expect(dl.bottom <= geo.bar.top + 0.5, 'dialogue box above the action menu').toBe(true);
      // The bed line fits its text box whole. The table line is longer than the 96px box on a short landscape or
      // 320px-wide screen, where the box scrolls by design, so only the table's geometry is checked there.
      if (id === 'bed') {
        const text = await page.locator(`${DIALOGUE} [data-dialogue-text]`).evaluate((el) => ({
          scrollHeight: el.scrollHeight,
          clientHeight: el.clientHeight,
        }));
        expect(text.scrollHeight, 'the whole dialogue line fits its text box').toBeLessThanOrEqual(text.clientHeight + 0.5);
      }
    });
    }
  });
}

test.describe('the table line on a standard phone', () => {
  test.use({
    viewport: { width: 375, height: 667 },
    hasTouch: true,
    isMobile: true,
    userAgent: devices['Pixel 7'].userAgent,
    deviceScaleFactor: 2,
  });

  test('the table line, the longest object line, is shown whole in the dialogue box', async ({ page }) => {
    test.setTimeout(90000);
    await enterSeededRoom(page);
    await tapObject(page, 'table');
    await expectLineAbout(page, 'table');
    const text = await page.locator(`${DIALOGUE} [data-dialogue-text]`).evaluate((el) => ({
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
    }));
    expect(text.scrollHeight, 'the whole table line fits its text box').toBeLessThanOrEqual(text.clientHeight + 0.5);
  });
});
