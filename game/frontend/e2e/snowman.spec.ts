import { test, expect, type Page } from '@playwright/test';
import { SNOWMAN_BUILT_LINE } from '../src/room/interactions';
import { winterRoom } from '../src/room/rooms/winterRoom';
import { findHorizontalOverflow, findOverlaps } from './geometry';
import { waitForLayoutSettled } from './settle';

// The snowman spot in the winter garden, phone touch. A started save with a carrot in the Backpack: tapping the
// snowman spot builds the snowman, shows it in the winter garden with the boy's line in full (no overlap with the
// top-right HUD button row), keeps it after a reload, and the carrot leaves the Backpack once it is used.
const STORAGE_KEY = 'worldseed.gameState.v1';
const START = '[data-start-screen]';
const WINTER = '[data-winter-screen]';
const WINTER_CANVAS = `${WINTER} [data-region="viewport"] canvas`;
const WINTER_DIALOGUE = `${WINTER} [data-region="dialogue"]`;
const WINTER_DIALOGUE_TEXT = `${WINTER} [data-region="dialogue"] [data-dialogue-text]`;
const SIGNBOARD = `${WINTER} [data-signboard]`;
const BAG = 'button[aria-label="Open inventory"]';
const WHAT_NEXT = '[data-what-next-button]';
const START_OVER = '[data-start-over-button]';
const HUD_ROW = [BAG, WHAT_NEXT, START_OVER];
const INVENTORY = '[data-inventory]';
const CARROT_ROW = `${INVENTORY} [data-item="carrot"]`;
const CARROT = { id: 'carrot', name: 'Carrot', description: 'A carrot pulled from the soil patch.', icon: 'carrot' };
// The winter scene's Phaser scene key and the texture key of the snowman art the scene shows once it is built.
const WINTER_SCENE_KEY = 'winter';
const SNOWMAN_TEXTURE = 'winter-snowman';
// The snowman spot is the winter room's snowman object: the boy walks to it and uses the carrot there.
const SNOWMAN_SPOT = winterRoom.objects.find((o) => o.id === 'snowman')!.position;
const WINTER_SPAWN = winterRoom.spawn ?? { x: 160, y: 150 };
// The winter scene's own size, the world coordinates the taps are mapped from.
const SCENE_W = 320;
const SCENE_H = 180;

const SIZES = [
  { name: 'portrait', width: 320, height: 568 },
  { name: 'landscape', width: 568, height: 320 },
];

type Pt = { x: number; y: number };

/** A started save in the winter garden at its spawn, holding a carrot and no snowman yet (or with it built). */
function winterSave(snowmanBuilt: boolean): Record<string, unknown> {
  return {
    version: 2,
    started: true,
    world: winterRoom.id,
    screen: 'garden',
    position: { ...WINTER_SPAWN },
    facing: 'down',
    doorUnlocked: true,
    dialogueLine: '',
    looted: ['chest:key'],
    lookedUnder: [],
    opened: [],
    inventory: snowmanBuilt ? [] : [CARROT],
    purse: 0,
    journal: ['Woke up in my room.', 'Stepped outside', 'Pulled a carrot from the soil patch.'],
    patch: 'planted',
    pot: 'empty',
    backpackOpened: true,
    watered: true,
    harvested: true,
    snowmanBuilt,
  };
}

async function enterWinter(page: Page, save: Record<string, unknown>): Promise<void> {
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
  await expect(page.locator(WINTER)).toBeVisible({ timeout: 15000 });
  await expect(page.locator(WINTER_CANVAS)).toBeVisible({ timeout: 15000 });
  await waitForLayoutSettled(page);
}

/** Taps a point of the winter scene. The point is mapped from the canvas and clamped to the visible viewport. */
async function tapScene(page: Page, point: Pt): Promise<void> {
  await waitForLayoutSettled(page);
  const box = await page.locator(WINTER_CANVAS).boundingBox();
  if (!box) throw new Error('winter canvas has no box');
  const vp = page.viewportSize();
  if (!vp) throw new Error('no viewport size');
  const fit = Math.min(box.width / SCENE_W, box.height / SCENE_H);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), max - 1);
  const x = clamp(box.x + box.width / 2 + (point.x - SCENE_W / 2) * zoom, vp.width);
  const y = clamp(box.y + box.height / 2 + (point.y - SCENE_H / 2) * zoom, vp.height);
  await page.touchscreen.tap(x, y);
}

/** True while the winter scene shows the snowman art: a visible game object with the snowman texture. */
async function snowmanOnScreen(page: Page): Promise<boolean> {
  return page.evaluate(
    ({ scene, texture }) => {
      const games = (window as unknown as { Phaser?: { GAMES?: any[] } }).Phaser?.GAMES ?? [];
      return games.some((game) => {
        const s = game.scene?.getScene(scene);
        const list: any[] = s?.children?.list ?? [];
        return list.some((o) => o.texture?.key === texture && o.visible && o.alpha > 0);
      });
    },
    { scene: WINTER_SCENE_KEY, texture: SNOWMAN_TEXTURE },
  );
}

/** Problems with the boy's line: missing, clipped, or outside the viewport. */
async function lineProblems(page: Page): Promise<string[]> {
  return page.evaluate(
    ({ text, region }) => {
      const problems: string[] = [];
      const el = document.querySelector<HTMLElement>(text);
      const box = document.querySelector<HTMLElement>(region);
      if (!el || !box) return ['dialogue line is missing'];
      const r = el.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (r.width === 0 && r.height === 0) problems.push('dialogue line is not shown');
      if (r.left < -0.5 || r.top < -0.5 || r.right > vw + 0.5 || r.bottom > vh + 0.5) {
        problems.push(`dialogue line outside the viewport: ${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)} in ${vw}x${vh}`);
      }
      if (el.scrollHeight > el.clientHeight + 1) problems.push(`dialogue line clipped vertically: sh=${el.scrollHeight} ch=${el.clientHeight}`);
      if (el.scrollWidth > el.clientWidth + 1) problems.push(`dialogue line clipped horizontally: sw=${el.scrollWidth} cw=${el.clientWidth}`);
      const b = box.getBoundingClientRect();
      if (b.bottom > vh + 0.5) problems.push('dialogue box runs below the viewport');
      return problems;
    },
    { text: WINTER_DIALOGUE_TEXT, region: WINTER_DIALOGUE },
  );
}

/** The HUD button row is inside the viewport and no HUD button touches the line or the signboard. */
async function expectHudClear(page: Page): Promise<void> {
  await waitForLayoutSettled(page);
  const offscreen = await page.evaluate((selectors) => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    return selectors.flatMap((s) =>
      Array.from(document.querySelectorAll(s))
        .map((el) => ({ s, r: el.getBoundingClientRect() }))
        .filter(({ r }) => r.width > 0 && r.height > 0)
        .filter(({ r }) => r.left < -0.5 || r.top < -0.5 || r.right > vw + 0.5 || r.bottom > vh + 0.5)
        .map(({ s }) => `HUD button outside the viewport: ${s}`),
    );
  }, HUD_ROW);
  const overflow = await findHorizontalOverflow(page);
  const overlaps = await findOverlaps(page, [WINTER_DIALOGUE_TEXT, ...HUD_ROW]);
  const signOverlaps = await findOverlaps(page, [SIGNBOARD, ...HUD_ROW]);
  const problems = [
    ...offscreen,
    ...(overflow.documentOverflow ? ['document scrolls horizontally'] : []),
    ...overlaps.map(([a, b]) => `overlap: ${a} x ${b}`),
    ...signOverlaps.map(([a, b]) => `overlap: ${a} x ${b}`),
    ...(await lineProblems(page)),
  ];
  expect(problems, problems.join('\n')).toEqual([]);
}

async function openBackpack(page: Page): Promise<void> {
  await waitForLayoutSettled(page);
  await page.locator(BAG).tap();
  await expect(page.locator(INVENTORY)).toBeVisible();
  await waitForLayoutSettled(page);
}

test.describe('snowman spot, phone touch', () => {
  for (const size of SIZES) {
    test.describe(`${size.name} ${size.width}x${size.height}`, () => {
      test.use({ viewport: { width: size.width, height: size.height }, hasTouch: true });

      test('the snowman spot builds the snowman, shows it with the boy\'s line in full, and keeps it after a reload', async ({ page }) => {
        test.setTimeout(180000);
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));

        await enterWinter(page, winterSave(false));
        expect(await snowmanOnScreen(page)).toBe(false);

        // The carrot builds the snowman: the boy walks to the spot, then the snowman shows with his line.
        await tapScene(page, SNOWMAN_SPOT);
        await expect.poll(() => snowmanOnScreen(page), { timeout: 60000 }).toBe(true);
        await expect(page.locator(WINTER_DIALOGUE_TEXT)).toHaveText(SNOWMAN_BUILT_LINE, { timeout: 30000 });
        await expectHudClear(page);

        // The carrot has been used: it is no longer in the Backpack.
        await openBackpack(page);
        await expect(page.locator(CARROT_ROW)).toHaveCount(0);
        await page.locator(`${INVENTORY} [data-action="close"]`).first().tap();
        await expect(page.locator(INVENTORY)).toBeHidden();

        // The built snowman is saved, and it is still shown after a reload.
        await expect
          .poll(async () => (await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY)) ?? '', { timeout: 10000 })
          .toContain('"snowmanBuilt":true');
        await page.reload();
        await waitForLayoutSettled(page);
        await expect(page.locator(WINTER_CANVAS)).toBeVisible({ timeout: 15000 });
        await expect.poll(() => snowmanOnScreen(page), { timeout: 30000 }).toBe(true);

        expect(errors).toEqual([]);
      });

      test('the Backpack lists the carrot in a started save', async ({ page }) => {
        test.setTimeout(120000);
        await enterWinter(page, winterSave(false));
        await openBackpack(page);
        await expect(page.locator(CARROT_ROW)).toBeVisible();
        await expect(page.locator(CARROT_ROW)).toContainText(CARROT.name);
        const iconLoaded = await page
          .locator(`${CARROT_ROW} img`)
          .evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0);
        expect(iconLoaded).toBe(true);

        const box = await page.locator(`${INVENTORY} .inventory__panel`).boundingBox();
        const vp = page.viewportSize();
        expect(box).not.toBeNull();
        expect(box!.x).toBeGreaterThanOrEqual(-0.5);
        expect(box!.y).toBeGreaterThanOrEqual(-0.5);
        expect(box!.x + box!.width).toBeLessThanOrEqual(vp!.width + 0.5);
        expect(box!.y + box!.height).toBeLessThanOrEqual(vp!.height + 0.5);
      });
    });
  }
});
