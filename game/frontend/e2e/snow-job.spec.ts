import { test, expect, type Page } from '@playwright/test';
import { waitForLayoutSettled } from './settle';
import { findHorizontalOverflow, findOverlaps } from './geometry';

// Phone touch: the snow job in the village. Tapping each of the 3 parcels pays one coin and counts it,
// a tap after the limit pays nothing, and the save keeps the count across a reload. Then the HUD button
// row (bag, WALK, SHELL) fits at the two smallest phone sizes with no horizontal overflow.
const STORAGE_KEY = 'worldseed.gameState.v1';
const VILLAGE = '[data-village-screen]';
const VILLAGE_CANVAS = `${VILLAGE} [data-village-viewport] canvas`;
const BAG = '[data-inventory-button]';
const WALK = `${VILLAGE} [data-action="walk"]`;
const SHELL = `${VILLAGE} [data-action="shell"]`;
const VILLAGE_SCENE = 'village';
const PARCEL_TEXTURE = 'village-parcel';

// Each parcel's tap point in village room units: the centre of its tap area (see parcelHitArea.ts).
const PARCELS = [
  { x: 130, y: 150 },
  { x: 200, y: 140 },
  { x: 150, y: 100 },
];

const SMALL_PHONE_SIZES = [
  { width: 320, height: 568 },
  { width: 568, height: 320 },
];

interface Saved {
  purse: number;
  parcels: number;
  journal: string[];
}

async function saved(page: Page): Promise<Saved | null> {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }, STORAGE_KEY);
}

/** Parcel sprites still drawn in the village scene, read from the running Phaser game. */
async function parcelSprites(page: Page): Promise<number> {
  return page.evaluate(
    ({ scene, texture }) => {
      type Listed = { texture?: { key: string } };
      type GameLike = { scene: { getScene(key: string): { children: { list: Listed[] } } | null } };
      const games = (window as unknown as { Phaser?: { GAMES?: GameLike[] } }).Phaser?.GAMES ?? [];
      const village = games[0]?.scene.getScene(scene);
      if (!village) return -1;
      return village.children.list.filter((c) => c.texture?.key === texture).length;
    },
    { scene: VILLAGE_SCENE, texture: PARCEL_TEXTURE },
  );
}

async function seedVillage(page: Page, purse: number, parcels: number): Promise<void> {
  await page.goto('/');
  await page.evaluate(
    ({ key, purse, parcels }) =>
      localStorage.setItem(
        key,
        JSON.stringify({
          version: 2,
          started: true,
          screen: 'village',
          position: { x: 160, y: 130 },
          facing: 'down',
          doorUnlocked: true,
          dialogueLine: '',
          looted: [],
          inventory: [],
          purse,
          parcels,
          journal: [],
        }),
      ),
    { key: STORAGE_KEY, purse, parcels },
  );
  await page.reload();
  await waitForLayoutSettled(page);
  await expect(page.locator(VILLAGE)).toBeVisible({ timeout: 15000 });
  await expect(page.locator(VILLAGE_CANVAS)).toBeVisible({ timeout: 15000 });
}

/** Taps a village room point through the touchscreen, clamped to the visible viewport. */
async function tapVillage(page: Page, point: { x: number; y: number }): Promise<void> {
  await waitForLayoutSettled(page);
  const box = await page.locator(VILLAGE_CANVAS).boundingBox();
  if (!box) throw new Error('village canvas has no box');
  const size = page.viewportSize();
  if (!size) throw new Error('no viewport size');
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), max - 1);
  const x = clamp(box.x + box.width / 2 + (point.x - 160) * zoom, size.width);
  const y = clamp(box.y + box.height / 2 + (point.y - 90) * zoom, size.height);
  await page.touchscreen.tap(x, y);
}

test.describe('snow job, phone touch', () => {
  test.use({ hasTouch: true });

  test('three taps pay three coins, the limit holds, and the save keeps it across reload', async ({ page }) => {
    test.setTimeout(150000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width: 390, height: 844 });
    await seedVillage(page, 0, 0);

    // all three parcels lie on the ground before any tap
    await expect.poll(() => parcelSprites(page), { timeout: 15000 }).toBe(PARCELS.length);

    // tap each parcel in turn; the boy walks there and the pickup pays one coin
    for (let i = 0; i < PARCELS.length; i++) {
      await tapVillage(page, PARCELS[i]);
      await expect.poll(async () => (await saved(page))?.parcels, { timeout: 30000 }).toBe(i + 1);
    }
    await expect.poll(async () => (await saved(page))?.purse, { timeout: 5000 }).toBe(3);
    await expect.poll(() => parcelSprites(page)).toBe(0);

    // reload: the purse and the count come back, and no parcel is drawn on the ground
    await page.reload();
    await waitForLayoutSettled(page);
    await expect(page.locator(VILLAGE_CANVAS)).toBeVisible({ timeout: 15000 });
    const reloaded = (await saved(page))!;
    expect(reloaded.purse).toBe(3);
    expect(reloaded.parcels).toBe(3);
    expect(reloaded.journal.filter((j) => j.startsWith('Picked up parcel'))).toHaveLength(3);
    await expect.poll(() => parcelSprites(page), { timeout: 15000 }).toBe(0);

    // the limit: the parcel spots are empty now, so tapping them pays nothing more
    for (const point of PARCELS) {
      await tapVillage(page, point);
    }
    await waitForLayoutSettled(page);
    const after = (await saved(page))!;
    expect(after.purse).toBe(3);
    expect(after.parcels).toBe(3);

    expect(errors, errors.join('\n')).toEqual([]);
  });

  for (const size of SMALL_PHONE_SIZES) {
    const label = `${size.width}x${size.height}`;

    test(`village HUD button row at ${label}: no overlap, no horizontal overflow`, async ({ page }) => {
      test.setTimeout(90000);
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.setViewportSize(size);
      await seedVillage(page, 0, 0);
      await waitForLayoutSettled(page);

      await expect(page.locator(BAG)).toBeVisible();
      await expect(page.locator(WALK)).toBeVisible();
      await expect(page.locator(SHELL)).toBeVisible();

      const overflow = await findHorizontalOverflow(page);
      expect(overflow.documentOverflow, `document scrolls horizontally at ${label}`).toBe(false);
      expect(overflow.offenders, `wider than the viewport at ${label}`).toEqual([]);

      const pairs = await findOverlaps(page, [BAG, WALK, SHELL]);
      expect(pairs, `HUD button overlap at ${label}`).toEqual([]);

      expect(errors, errors.join('\n')).toEqual([]);
    });
  }
});
