import { test, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VIEWPORTS } from './viewports';
import { waitForLayoutSettled } from './settle';
import { findHorizontalOverflow, findOverlaps } from './geometry';

// Layout of the seed planting screens at every viewport: the backpack with the seed's USE action, and the
// home garden with the soil patch. Checked with DOM and Phaser geometry: no horizontal overflow, no
// unintended overlap, no clipped text, and the USE action and the patch are on screen.
const STORAGE_KEY = 'worldseed.gameState.v1';
const START = '[data-start-screen]';
const ROOM = '[data-room-screen]';
const GARDEN = '[data-garden-screen]';
const ROOM_CANVAS = `${ROOM} [data-region="viewport"] canvas`;
const GARDEN_CANVAS = `${GARDEN} [data-region="viewport"] canvas`;
const GARDEN_TEXT = `${GARDEN} [data-region="dialogue"] [data-dialogue-text]`;
const BAG = 'button[aria-label="Open inventory"]';
const INVENTORY = '[data-inventory]';
const SEED_ROW = `${INVENTORY} [data-item="seed"]`;
const DOOR = { x: 160, y: 170 };
const TABLE = { x: 240, y: 110 };
const WORLD_CHOICE = '[data-world-choice]';
const ART = { width: 320, height: 180 };
const HINT = /plant this seed at the soil patch/i;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Screenshots go to the worktree's .devion-shots/ folder (never committed).
const SHOTS_DIR = path.join(__dirname, '..', '..', '..', '.devion-shots');
mkdirSync(SHOTS_DIR, { recursive: true });

async function startFresh(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate((key) => localStorage.removeItem(key), STORAGE_KEY);
  await page.reload();
  await waitForLayoutSettled(page);
  await expect(page.locator(START)).toBeVisible();
  await page.getByRole('button', { name: /start adventure/i }).click();
  await expect(page.locator(ROOM_CANVAS)).toBeVisible({ timeout: 15000 });
  await waitForLayoutSettled(page);
}

async function openBag(page: Page): Promise<void> {
  await waitForLayoutSettled(page);
  await page.locator(BAG).click();
  await expect(page.locator(INVENTORY)).toBeVisible({ timeout: 15000 });
  await waitForLayoutSettled(page);
}

/** Taps a point of the room's 320x180 art with the mouse, on the canvas as laid out. */
async function tapRoomArt(page: Page, ax: number, ay: number): Promise<void> {
  await waitForLayoutSettled(page);
  const box = await page.locator(ROOM_CANVAS).boundingBox();
  if (!box) throw new Error('room canvas has no box');
  const fit = Math.min(box.width / ART.width, box.height / ART.height);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  await page.mouse.click(box.x + box.width / 2 + (ax - 160) * zoom, box.y + box.height / 2 + (ay - 90) * zoom);
}

/** The door is locked until the boy takes the old key from the table; a fresh game has no key yet. */
async function takeKeyFromTable(page: Page): Promise<void> {
  await tapRoomArt(page, TABLE.x, TABLE.y);
  const bar = page.locator(`${ROOM} [data-action-bar]`);
  await expect(bar.locator('[data-action="search"]')).toBeVisible({ timeout: 30000 });
  await bar.locator('[data-action="search"]').click();
  await bar.locator('[data-action="loot"]').click();
  await expect
    .poll(async () => (await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY)) ?? '')
    .toContain('"old-key"');
}

async function walkToGarden(page: Page): Promise<void> {
  await takeKeyFromTable(page);
  await tapRoomArt(page, DOOR.x, DOOR.y);
  const choice = page.locator('[data-door-choice]');
  await expect(choice).toBeVisible({ timeout: 30000 });
  await waitForLayoutSettled(page);
  await choice.locator('[data-action="go"]').click();
  // GO OUTSIDE asks where to: the home garden is the first world.
  const worlds = page.locator(WORLD_CHOICE);
  await expect(worlds).toBeVisible({ timeout: 15000 });
  await worlds.locator('[data-action="garden"]').click();
  await expect(page.locator(GARDEN)).toBeVisible({ timeout: 15000 });
  await waitForLayoutSettled(page);
}

/** The soil patch's drawn rectangle in art coordinates, from the garden scene's Phaser sprite. */
async function soilPatchRect(page: Page): Promise<{ left: number; top: number; right: number; bottom: number } | null> {
  return page.evaluate(() => {
    const games = (window as any).Phaser?.GAMES ?? [];
    for (const g of games) {
      for (const scene of g.scene.getScenes(false)) {
        if (scene.sys?.settings?.key !== 'garden') continue;
        for (const o of scene.children?.list ?? []) {
          if (o.texture?.key !== 'garden-soil-patch') continue;
          const left = o.x - o.displayWidth * o.originX;
          const top = o.y - o.displayHeight * o.originY;
          return { left, top, right: left + o.displayWidth, bottom: top + o.displayHeight };
        }
      }
    }
    return null;
  });
}

for (const vp of VIEWPORTS) {
  test.describe(`seed layout at ${vp.name} ${vp.width}x${vp.height}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('backpack shows the seed with USE: on screen, no overflow, no overlap, no clipped text', async ({ page }) => {
      test.setTimeout(90000);
      await startFresh(page);
      await openBag(page);

      const inventory = page.locator(INVENTORY);
      const row = inventory.locator('[data-item="seed"]');
      const use = row.locator('[data-action="use"]');
      await expect(row).toBeVisible();
      await expect(use).toBeVisible();
      // The seed's own picture loads (a broken picture has no natural width).
      await expect.poll(() => row.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
      await use.scrollIntoViewIfNeeded();
      await waitForLayoutSettled(page);

      const info = await use.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const item = el.closest('.inventory__item') as HTMLElement | null;
        const scroll = el.closest('.inventory__scroll') as HTMLElement | null;
        const s = scroll ? scroll.getBoundingClientRect() : null;
        const vw = document.documentElement.clientWidth;
        const vh = window.innerHeight;
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        const hits = (a: DOMRect, b: DOMRect) =>
          Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
        const siblings = ['.inventory__icon', '.inventory__name', '.inventory__desc']
          .map((sel) => item?.querySelector(sel)?.getBoundingClientRect())
          .filter((b): b is DOMRect => !!b);
        const textNodes = ['.inventory__name', '.inventory__desc']
          .map((sel) => item?.querySelector(sel) as HTMLElement | null)
          .filter((n): n is HTMLElement => !!n);
        return {
          inViewport: r.left >= -0.5 && r.right <= vw + 0.5 && r.top >= -0.5 && r.bottom <= vh + 0.5,
          inScroll: !s || (r.top >= s.top - 0.5 && r.bottom <= s.bottom + 0.5 && r.left >= s.left - 0.5 && r.right <= s.right + 0.5),
          hit: !!hit && el.contains(hit),
          overlapsOther: siblings.some((b) => hits(r, b)),
          useClipped: el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1,
          textClipped: textNodes.some((n) => n.scrollWidth > n.clientWidth + 1),
        };
      });
      expect(info.inViewport, 'USE inside the viewport').toBe(true);
      expect(info.inScroll, 'USE inside the backpack scroll area').toBe(true);
      expect(info.hit, 'USE not covered').toBe(true);
      expect(info.overlapsOther, 'USE does not overlap the seed text or icon').toBe(false);
      expect(info.useClipped, 'USE label not clipped').toBe(false);
      expect(info.textClipped, 'seed text not clipped').toBe(false);

      const overflow = await findHorizontalOverflow(page);
      expect(overflow.documentOverflow, `overflow: ${overflow.offenders.join(', ')}`).toBe(false);
      expect(overflow.offenders).toEqual([]);

      const overlaps = await findOverlaps(page, ['[data-inventory] .inventory__head', '[data-inventory] .inventory__scroll'], {
        ignoreParentChild: true,
      });
      expect(overlaps).toEqual([]);

      await page.screenshot({ path: path.join(SHOTS_DIR, `seed-inventory-${vp.name}.png`) });
    });

    test('garden shows the soil patch: on screen, no overflow, no overlap, text not clipped', async ({ page }) => {
      test.setTimeout(90000);
      await startFresh(page);
      await walkToGarden(page);

      const canvas = await page.locator(GARDEN_CANVAS).boundingBox();
      expect(canvas, 'garden canvas has a box').not.toBeNull();
      expect(canvas!.width).toBeGreaterThan(0);
      expect(canvas!.height).toBeGreaterThan(0);
      expect(canvas!.x).toBeGreaterThanOrEqual(-0.5);
      expect(canvas!.y).toBeGreaterThanOrEqual(-0.5);
      expect(canvas!.x + canvas!.width).toBeLessThanOrEqual(vp.width + 0.5);
      expect(canvas!.y + canvas!.height).toBeLessThanOrEqual(vp.height + 0.5);

      // The patch is drawn on the art, inside its bounds.
      const patch = await soilPatchRect(page);
      expect(patch, 'soil patch is drawn in the garden').not.toBeNull();
      expect(patch!.left).toBeGreaterThanOrEqual(0);
      expect(patch!.top).toBeGreaterThanOrEqual(0);
      expect(patch!.right).toBeLessThanOrEqual(ART.width);
      expect(patch!.bottom).toBeLessThanOrEqual(ART.height);

      // The boy's guidance line is shown in full.
      const text = page.locator(GARDEN_TEXT);
      await expect(text).toHaveText(HINT, { timeout: 15000 });
      const textFits = await text.evaluate(
        (el) => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1,
      );
      expect(textFits, 'garden dialogue text not clipped').toBe(true);

      const overflow = await findHorizontalOverflow(page);
      expect(overflow.documentOverflow, `overflow: ${overflow.offenders.join(', ')}`).toBe(false);
      expect(overflow.offenders).toEqual([]);

      const overlaps = await findOverlaps(page, [`${GARDEN} [data-region="viewport"]`, `${GARDEN} [data-region="dialogue"]`]);
      expect(overlaps).toEqual([]);

      await page.screenshot({ path: path.join(SHOTS_DIR, `seed-garden-${vp.name}.png`) });
    });
  });
}
