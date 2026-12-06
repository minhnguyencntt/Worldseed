import { test, expect, type Page } from '@playwright/test';
import { boysRoom } from '../src/room/rooms/boysRoom';
import { villageRoom } from '../src/room/rooms/villageRoom';
import { waitForLayoutSettled } from './settle';

// The round trip by touch on a phone: a tap on the Home Garden's gate walks the boy to the village and opens it,
// and a tap on the village's right gate walks him back to the Home Garden. Nothing on the screen he arrives on
// overlaps the top-right HUD button row.
const STORAGE_KEY = 'worldseed.gameState.v1';
const GARDEN = '[data-garden-screen]';
const GARDEN_CANVAS = `${GARDEN} [data-region="viewport"] canvas`;
const VILLAGE = '[data-village-screen]';
const VILLAGE_CANVAS = `${VILLAGE} [data-village-viewport] canvas`;
const HUD_BUTTON = '.hud-button';

type Pt = { x: number; y: number };
type Size = { width: number; height: number };

/** The Home Garden's gate, in its room pixels (the drawn gate's middle, the same point the garden scene taps). */
const HOME_GATE: Pt = { x: 160, y: 170 };
/** The village's right-hand gate, in its room pixels: the drawn gate's middle (the Winter Gate). */
const VILLAGE_RIGHT_GATE: Pt = { x: 282, y: 130 };

const GARDEN_SIZE: Size = { width: boysRoom.width, height: boysRoom.height };
const VILLAGE_SIZE: Size = { width: villageRoom.width, height: villageRoom.height };

/** The phones the round trip must work on. */
const PHONES: { name: string; width: number; height: number }[] = [
  { name: '390x844 portrait', width: 390, height: 844 },
  { name: '320x568 small portrait', width: 320, height: 568 },
  { name: '568x320 landscape', width: 568, height: 320 },
];

test.use({ hasTouch: true, isMobile: true });

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** A started save in the Home Garden, the boy at the gate's ground, reached by reloading it (never through 'Start adventure'). */
async function seedHomeGarden(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate(
    ({ key, world }) => {
      localStorage.setItem(
        key,
        JSON.stringify({
          version: 2,
          started: true,
          screen: 'garden',
          world,
          position: { x: 160, y: 150 },
          facing: 'down',
          doorUnlocked: true,
          dialogueLine: '',
          looted: [],
          inventory: [],
          journal: [],
        }),
      );
    },
    { key: STORAGE_KEY, world: boysRoom.id },
  );
  await page.reload();
  await expect(page.locator(GARDEN_CANVAS)).toBeVisible({ timeout: 15000 });
  await waitForLayoutSettled(page);
}

/** A client point for a room point on a canvas, scaled as the scene scales it, kept inside the viewport. */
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

/** Boxes of the visible UI of one screen that must stay clear of the HUD button row. */
async function screenBoxes(page: Page, screen: string): Promise<{ name: string; x: number; y: number; right: number; bottom: number }[]> {
  return page.evaluate(
    ({ scope }) => {
      const selectors = [
        `${scope} [data-region="dialogue"]`,
        `${scope} [data-action-bar]`,
        `${scope} [data-exit-label]`,
        `${scope} [data-action]`,
      ];
      const out: { name: string; x: number; y: number; right: number; bottom: number }[] = [];
      for (const sel of selectors) {
        document.querySelectorAll<HTMLElement>(sel).forEach((el, i) => {
          if (el.getClientRects().length === 0) return;
          if (getComputedStyle(el).visibility === 'hidden') return;
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) return;
          out.push({ name: `${sel}#${i}`, x: r.left, y: r.top, right: r.right, bottom: r.bottom });
        });
      }
      return out;
    },
    { scope: screen },
  );
}

/** Each visible piece of the screen's UI, checked against every HUD button of the top-right row. */
async function expectNoHudOverlap(page: Page, screen: string): Promise<void> {
  const boxes = await screenBoxes(page, screen);
  const huds = await page.evaluate((sel) => {
    return Array.from(document.querySelectorAll<HTMLElement>(sel))
      .filter((el) => el.getClientRects().length > 0)
      .map((el) => {
        const r = el.getBoundingClientRect();
        return { name: el.getAttribute('aria-label') ?? el.textContent?.trim() ?? sel, x: r.left, y: r.top, right: r.right, bottom: r.bottom };
      });
  }, HUD_BUTTON);
  expect(huds.length, 'the HUD button row is on the page').toBeGreaterThan(0);
  for (const b of boxes) {
    for (const h of huds) {
      const overlaps = b.x < h.right && h.x < b.right && b.y < h.bottom && h.y < b.bottom;
      expect(overlaps, `${b.name} must not overlap HUD button "${h.name}"`).toBe(false);
    }
  }
}

for (const phone of PHONES) {
  test.describe(`garden gate to village and back, touch, ${phone.name}`, () => {
    test.use({ viewport: { width: phone.width, height: phone.height } });

    test('the Home Garden gate opens the village, and the village gate returns the boy to the Home Garden', async ({ page }) => {
      test.setTimeout(120000);
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await seedHomeGarden(page);

      await tapRoom(page, GARDEN_CANVAS, GARDEN_SIZE, HOME_GATE);
      await expect(page.locator(VILLAGE)).toBeVisible({ timeout: 20000 });
      await expect(page.locator(GARDEN)).toHaveCount(0);
      await waitForLayoutSettled(page);
      await expectNoHudOverlap(page, VILLAGE);

      await tapRoom(page, VILLAGE_CANVAS, VILLAGE_SIZE, VILLAGE_RIGHT_GATE);
      await expect(page.locator(GARDEN)).toBeVisible({ timeout: 20000 });
      await expect(page.locator(VILLAGE)).toHaveCount(0);
      await waitForLayoutSettled(page);
      await expectNoHudOverlap(page, GARDEN);

      expect(errors, errors.join('\n')).toEqual([]);
    });
  });
}
