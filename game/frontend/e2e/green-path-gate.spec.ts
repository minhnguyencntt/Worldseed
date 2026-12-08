import { test, expect, type Locator, type Page } from '@playwright/test';
import { boysRoom } from '../src/room/rooms/boysRoom';
import { waitForLayoutSettled } from './settle';

// The Home Garden's gate by touch on a phone. With the map and the directions both in hand, the gate says
// "I have the map, let's go." and offers Green Forest (the primary choice, 44px or more) and Village (secondary,
// 44px or more). Each choice opens its screen. With only one of the two, the gate takes the boy to the village
// as before, with no Green Forest offered. Nothing in the choice overlaps the top-right HUD button row.

const STORAGE_KEY = 'worldseed.gameState.v1';
const GARDEN = '[data-garden-screen]';
const GARDEN_CANVAS = `${GARDEN} [data-region="viewport"] canvas`;
const GARDEN_DIALOGUE = `${GARDEN} [data-region="dialogue"]`;
const VILLAGE = '[data-village-screen]';
const FOREST = '[data-forest-screen]';
const HUD_BUTTON = '.hud-button';

const GREEN_PATH_LINE = /I have the map, let's go\./i;
const FOREST_CHOICE = { name: /green forest/i };
const VILLAGE_CHOICE = { name: /village/i };
/** The primary CTA fill: Glowing Amber Gold #E5A93B. */
const PRIMARY_FILL = 'rgb(229, 169, 59)';
const MIN_TARGET = 44;

type Pt = { x: number; y: number };
type Size = { width: number; height: number };

/** The Home Garden's gate, in its room pixels (the drawn gate's middle, the same point the garden scene taps). */
const HOME_GATE: Pt = { x: 160, y: 170 };
const GARDEN_SIZE: Size = { width: boysRoom.width, height: boysRoom.height };

/** The phones the gate must work on. */
const PHONES: { name: string; width: number; height: number }[] = [
  { name: '320x568 small portrait', width: 320, height: 568 },
  { name: '568x320 landscape', width: 568, height: 320 },
  { name: '390x844 portrait', width: 390, height: 844 },
];

test.use({ hasTouch: true, isMobile: true });

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** A started save in the Home Garden with every field the loader needs. `facts` says which of the two are in hand. */
function gardenSave(facts: { map: boolean; directions: boolean }): Record<string, unknown> {
  return {
    version: 2,
    started: true,
    screen: 'garden',
    world: boysRoom.id,
    position: { x: 160, y: 150 },
    facing: 'down',
    doorUnlocked: true,
    dialogueLine: '',
    looted: [],
    lookedUnder: facts.map ? ['bed'] : [],
    opened: [],
    inventory: [],
    purse: 0,
    parcels: 0,
    journal: [],
    patch: 'empty',
    pot: 'empty',
    backpackOpened: false,
    watered: false,
    harvested: false,
    snowmanBuilt: false,
    askedAboutRoad: facts.directions,
    weatherTurn: 0,
    mapMarkFollowed: false,
    questsPaid: [],
    villageFrom: 'home-garden',
  };
}

/** Seeds the save and reloads it, so the started game resumes on its own screen (START ADVENTURE is never clicked). */
async function seedGarden(page: Page, facts: { map: boolean; directions: boolean }): Promise<void> {
  await page.goto('/');
  await page.evaluate(
    ({ key, save }) => {
      localStorage.clear();
      localStorage.setItem(key, JSON.stringify(save));
    },
    { key: STORAGE_KEY, save: gardenSave(facts) },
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

/** Every visible HUD button of the top-right row, as client rectangles. */
async function hudBoxes(page: Page): Promise<{ name: string; x: number; y: number; right: number; bottom: number }[]> {
  return page.evaluate((sel) => {
    return Array.from(document.querySelectorAll<HTMLElement>(sel))
      .filter((el) => el.getClientRects().length > 0)
      .map((el) => {
        const r = el.getBoundingClientRect();
        return { name: el.getAttribute('aria-label') ?? el.textContent?.trim() ?? sel, x: r.left, y: r.top, right: r.right, bottom: r.bottom };
      });
  }, HUD_BUTTON);
}

/** The client rectangle of a locator's element. */
async function rectOf(locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await locator.boundingBox();
  if (!box) throw new Error('element has no box');
  return box;
}

for (const phone of PHONES) {
  test.describe(`home garden gate, green path, touch, ${phone.name}`, () => {
    test.use({ viewport: { width: phone.width, height: phone.height } });

    test('with the map and the directions: the line shows, and Green Forest and Village are offered', async ({ page }) => {
      test.setTimeout(120000);
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await seedGarden(page, { map: true, directions: true });

      await tapRoom(page, GARDEN_CANVAS, GARDEN_SIZE, HOME_GATE);
      await expect(page.locator(GARDEN).getByText(GREEN_PATH_LINE).first()).toBeVisible({ timeout: 20000 });
      await expect(page.locator(VILLAGE)).toHaveCount(0);

      const forest = page.getByRole('button', FOREST_CHOICE);
      const village = page.getByRole('button', VILLAGE_CHOICE);
      await expect(forest).toBeVisible();
      await expect(village).toBeVisible();
      await waitForLayoutSettled(page);

      // Both choices are touch-sized and inside the viewport.
      const view = page.viewportSize()!;
      for (const [label, choice] of [
        ['Green Forest', forest],
        ['Village', village],
      ] as const) {
        const r = await rectOf(choice);
        expect(r.width, `${label} width`).toBeGreaterThanOrEqual(MIN_TARGET);
        expect(r.height, `${label} height`).toBeGreaterThanOrEqual(MIN_TARGET);
        expect(r.x, `${label} left edge`).toBeGreaterThanOrEqual(0);
        expect(r.x + r.width, `${label} right edge`).toBeLessThanOrEqual(view.width);
        expect(r.y + r.height, `${label} bottom edge`).toBeLessThanOrEqual(view.height);
      }

      // Green Forest is the primary (amber) choice; Village is the secondary one.
      expect(await forest.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(PRIMARY_FILL);
      expect(await village.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(PRIMARY_FILL);

      // The gate's name label, shown by the tap, is hidden while the choice is open: it never sits over the buttons.
      await expect(page.locator(`${GARDEN} [data-exit-label]:not([hidden])`)).toHaveCount(0);

      // The line and both choices stay clear of the top-right HUD button row.
      const huds = await hudBoxes(page);
      expect(huds.length, 'the HUD button row is on the page').toBeGreaterThan(0);
      const pieces: { name: string; box: { x: number; y: number; width: number; height: number } }[] = [
        { name: 'Green Forest', box: await rectOf(forest) },
        { name: 'Village', box: await rectOf(village) },
        { name: 'dialogue', box: await rectOf(page.locator(GARDEN_DIALOGUE).first()) },
      ];
      for (const piece of pieces) {
        for (const h of huds) {
          const overlaps =
            piece.box.x < h.right && h.x < piece.box.x + piece.box.width && piece.box.y < h.bottom && h.y < piece.box.y + piece.box.height;
          expect(overlaps, `${piece.name} must not overlap HUD button "${h.name}"`).toBe(false);
        }
      }

      expect(errors, errors.join('\n')).toEqual([]);
    });

    test('the Green Forest choice opens the Green Forest screen', async ({ page }) => {
      test.setTimeout(120000);
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await seedGarden(page, { map: true, directions: true });

      await tapRoom(page, GARDEN_CANVAS, GARDEN_SIZE, HOME_GATE);
      await expect(page.getByRole('button', FOREST_CHOICE)).toBeVisible({ timeout: 20000 });
      await page.getByRole('button', FOREST_CHOICE).tap();

      await expect(page.locator(FOREST)).toBeVisible({ timeout: 20000 });
      await expect(page.locator(VILLAGE)).toHaveCount(0);
      await waitForLayoutSettled(page);

      expect(errors, errors.join('\n')).toEqual([]);
    });

    test('the Village choice opens the village', async ({ page }) => {
      test.setTimeout(120000);
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await seedGarden(page, { map: true, directions: true });

      await tapRoom(page, GARDEN_CANVAS, GARDEN_SIZE, HOME_GATE);
      await expect(page.getByRole('button', VILLAGE_CHOICE)).toBeVisible({ timeout: 20000 });
      await page.getByRole('button', VILLAGE_CHOICE).tap();

      await expect(page.locator(VILLAGE)).toBeVisible({ timeout: 20000 });
      await expect(page.locator(FOREST)).toHaveCount(0);
      await waitForLayoutSettled(page);

      expect(errors, errors.join('\n')).toEqual([]);
    });

    for (const facts of [
      { name: 'the map without the directions', map: true, directions: false },
      { name: 'the directions without the map', map: false, directions: true },
    ]) {
      test(`with only ${facts.name}: the gate goes to the village, no Green Forest offered`, async ({ page }) => {
        test.setTimeout(120000);
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await seedGarden(page, facts);

        await tapRoom(page, GARDEN_CANVAS, GARDEN_SIZE, HOME_GATE);
        await expect(page.locator(VILLAGE)).toBeVisible({ timeout: 20000 });
        await expect(page.locator(GARDEN)).toHaveCount(0);
        await expect(page.getByRole('button', FOREST_CHOICE)).toHaveCount(0);
        await expect(page.getByText(GREEN_PATH_LINE)).toHaveCount(0);
        await waitForLayoutSettled(page);

        expect(errors, errors.join('\n')).toEqual([]);
      });
    }
  });
}
