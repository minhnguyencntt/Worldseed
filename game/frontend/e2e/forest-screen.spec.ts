import { test, expect, type Page } from '@playwright/test';
import { forestRoom } from '../src/room/rooms/forestRoom';
import { FALLEN_LANTERN_LINE } from '../src/room/interactions';
import { waitForLayoutSettled } from './settle';

// The Green Forest by touch on a small phone. A started save on the forest: the seed bag is tapped into the
// backpack once, the fallen lantern gives its line, and the trail back walks the boy to the Home Garden. A reload
// on the forest resumes there with the bag still taken. The screen never scrolls sideways and nothing on it
// overlaps the top-right HUD button row.
const STORAGE_KEY = 'worldseed.gameState.v1';
const FOREST = '[data-forest-screen]';
const FOREST_CANVAS = `${FOREST} [data-region="viewport"] canvas`;
const GARDEN = '[data-garden-screen]';
const HUD_BUTTON = '.hud-button';
const BAG = 'button[aria-label="Open inventory"]';
const INVENTORY = '[data-inventory]';
const BAG_ROW = `${INVENTORY} [data-item="seed-bag"]`;

type Pt = { x: number; y: number };
type Size = { width: number; height: number };

const FOREST_SIZE: Size = { width: forestRoom.width, height: forestRoom.height };
const roomPoint = (id: string): Pt => {
  const o = forestRoom.objects.find((obj) => obj.id === id);
  if (!o) throw new Error(`forest room has no ${id} object`);
  return o.position;
};

/** The phones the forest must work on: the small portrait and the small landscape. */
const PHONES: { name: string; width: number; height: number }[] = [
  { name: '320x568 small portrait', width: 320, height: 568 },
  { name: '568x320 landscape', width: 568, height: 320 },
];

test.use({ hasTouch: true, isMobile: true });

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** A started save on the forest with every field the loader needs. `taken` says whether the bag is already in the backpack. */
function forestSave(taken: boolean): Record<string, unknown> {
  return {
    version: 2,
    started: true,
    screen: 'forest',
    world: 'boys-room',
    position: { ...(forestRoom.spawn ?? { x: 160, y: 120 }) },
    facing: 'down',
    doorUnlocked: true,
    dialogueLine: '',
    looted: ['bed'],
    lookedUnder: [],
    opened: [],
    inventory: taken ? [{ id: 'seed-bag', name: 'Seed bag', description: 'A small bag of seeds, found on the forest trail.', icon: 'seed-bag' }] : [],
    purse: 3,
    parcels: 0,
    journal: taken ? ['Found a seed bag on the forest trail.'] : [],
    patch: 'empty',
    pot: 'empty',
    backpackOpened: true,
    watered: false,
    harvested: false,
    snowmanBuilt: false,
    askedAboutRoad: false,
    weatherTurn: 0,
    mapMarkFollowed: false,
    questsPaid: [],
    villageFrom: 'winter-garden',
  };
}

/** Seeds the save and reloads it, so the started game resumes on its own screen (START ADVENTURE is never clicked). */
async function enterForest(page: Page, taken: boolean): Promise<void> {
  await page.goto('/');
  await page.evaluate(
    ({ key, save }) => {
      localStorage.clear();
      localStorage.setItem(key, JSON.stringify(save));
    },
    { key: STORAGE_KEY, save: forestSave(taken) },
  );
  await page.reload();
  await waitForLayoutSettled(page);
  await expect(page.locator(FOREST_CANVAS)).toBeVisible({ timeout: 15000 });
  await waitForLayoutSettled(page);
}

async function savedGame(page: Page): Promise<{ screen: string; inventory: { id: string }[]; journal: string[] } | null> {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }, STORAGE_KEY);
}

/** A client point for a room point on the forest canvas, scaled as the scene scales it, kept inside the viewport. */
async function clientPoint(page: Page, pt: Pt): Promise<Pt> {
  await waitForLayoutSettled(page);
  const box = await page.locator(FOREST_CANVAS).boundingBox();
  if (!box) throw new Error(`${FOREST_CANVAS} has no box`);
  const fit = Math.min(box.width / FOREST_SIZE.width, box.height / FOREST_SIZE.height);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  const view = page.viewportSize()!;
  return {
    x: clamp(box.x + box.width / 2 + (pt.x - FOREST_SIZE.width / 2) * zoom, 0, view.width - 1),
    y: clamp(box.y + box.height / 2 + (pt.y - FOREST_SIZE.height / 2) * zoom, 0, view.height - 1),
  };
}

async function tapRoom(page: Page, id: string): Promise<void> {
  const p = await clientPoint(page, roomPoint(id));
  await page.touchscreen.tap(p.x, p.y);
}

/** The visible UI pieces of the forest that must stay clear of the HUD button row. */
async function screenBoxes(page: Page): Promise<{ name: string; x: number; y: number; right: number; bottom: number }[]> {
  return page.evaluate((scope) => {
    const selectors = [
      `${scope} [data-region="dialogue"]`,
      `${scope} [data-action-bar]`,
      `${scope} [data-exit-label]`,
      `${scope} [data-action]`,
      `${scope} [data-signboard]`,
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
  }, FOREST);
}

/** The forest's dialogue shows its whole line: the text is not scrolled or cut inside its panel, and the panel is on screen. */
async function expectWholeDialogue(page: Page): Promise<void> {
  const geo = await page.evaluate((scope) => {
    const panel = document.querySelector<HTMLElement>(`${scope} [data-region="dialogue"] .dialogue`);
    const text = document.querySelector<HTMLElement>(`${scope} [data-dialogue-text]`);
    if (!panel || !text) return null;
    const p = panel.getBoundingClientRect();
    const t = text.getBoundingClientRect();
    return {
      cut: text.scrollHeight - text.clientHeight,
      panelBottom: p.bottom,
      textBottom: t.bottom,
      viewH: window.innerHeight,
    };
  }, FOREST);
  expect(geo, 'the forest dialogue is on the page').not.toBeNull();
  expect(geo!.cut, 'the dialogue text is not cut inside its panel').toBeLessThanOrEqual(1);
  expect(geo!.panelBottom, 'the dialogue panel is on screen').toBeLessThanOrEqual(geo!.viewH);
}

/** Each visible piece of the forest's UI checked against every HUD button of the top-right row. */
async function expectNoHudOverlap(page: Page): Promise<void> {
  const boxes = await screenBoxes(page);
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

/** No horizontal scrolling: the page is never wider than the viewport. */
async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const widths = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(widths.scroll, 'no horizontal scrolling').toBeLessThanOrEqual(widths.client);
}

for (const phone of PHONES) {
  test.describe(`green forest, touch, ${phone.name}`, () => {
    test.use({ viewport: { width: phone.width, height: phone.height } });

    test('the bag is taken once, the lantern gives its line, and the trail returns the boy to the Home Garden', async ({ page }) => {
      test.setTimeout(120000);
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await enterForest(page, false);
      await expectNoHorizontalOverflow(page);
      await expectNoHudOverlap(page);

      await tapRoom(page, 'seed-bag');
      await expect
        .poll(async () => (await savedGame(page))?.inventory.filter((i) => i.id === 'seed-bag').length, { timeout: 15000 })
        .toBe(1);
      await tapRoom(page, 'seed-bag');
      await waitForLayoutSettled(page);
      expect((await savedGame(page))?.inventory.filter((i) => i.id === 'seed-bag').length).toBe(1);

      await tapRoom(page, 'fallen-lantern');
      await expect(page.locator(`${FOREST} [data-region="dialogue"]`)).toContainText(FALLEN_LANTERN_LINE, { timeout: 15000 });
      await expectNoHudOverlap(page);
      await expectWholeDialogue(page);

      await tapRoom(page, 'trail');
      await expect(page.locator(GARDEN)).toBeVisible({ timeout: 20000 });
      await expect(page.locator(FOREST)).toHaveCount(0);
      await waitForLayoutSettled(page);
      await expectNoHorizontalOverflow(page);
      await expectNoHudOverlap(page);

      expect(errors, errors.join('\n')).toEqual([]);
    });

    test('a reload on the forest resumes there with the bag still taken, listed once in the backpack', async ({ page }) => {
      test.setTimeout(120000);
      // The save already holds the bag (taken before the reload): the forest resumes, and a tap on the bag adds nothing.
      await enterForest(page, true);
      await expect(page.locator(FOREST)).toBeVisible();
      await expectNoHorizontalOverflow(page);

      await tapRoom(page, 'seed-bag');
      await waitForLayoutSettled(page);
      expect((await savedGame(page))?.screen).toBe('forest');
      expect((await savedGame(page))?.inventory.filter((i) => i.id === 'seed-bag').length).toBe(1);

      await page.locator(BAG).tap();
      await expect(page.locator(INVENTORY)).toBeVisible({ timeout: 15000 });
      await waitForLayoutSettled(page);
      await expect(page.locator(BAG_ROW)).toHaveCount(1);
      await expectNoHorizontalOverflow(page);
    });
  });
}
