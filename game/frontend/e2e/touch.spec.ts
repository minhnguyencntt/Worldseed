import { test, expect, devices, type Page } from '@playwright/test';

// Real touch taps on a hasTouch/isMobile profile: floor walks, objects open actions,
// and nothing zooms, scrolls, or swallows the tap.
const STORAGE_KEY = 'worldseed.gameState.v1';
const ROOM = '[data-room-screen]';
const START = '[data-start-screen]';
const CANVAS = `${ROOM} [data-region="viewport"] canvas`;
const SPAWN = { x: 160, y: 130 };

const PROFILES = [
  { name: '320x568', width: 320, height: 568 },
  { name: '390x844', width: 390, height: 844 },
];

async function savedPos(page: Page): Promise<{ x: number; y: number } | null> {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw).position ?? null) : null;
  }, STORAGE_KEY);
}

async function enterRoom(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator(START)).toBeVisible();
  await page.getByRole('button', { name: /start adventure/i }).tap();
  await expect(page.locator(START)).toHaveCount(0, { timeout: 5000 });
  await expect(page.locator(CANVAS)).toBeVisible();
}

async function roomToClient(page: Page, rx: number, ry: number): Promise<{ x: number; y: number }> {
  const box = await page.locator(CANVAS).boundingBox();
  if (!box) throw new Error('room canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  return { x: box.x + box.width / 2 + (rx - 160) * zoom, y: box.y + box.height / 2 + (ry - 90) * zoom };
}

/** The element hit at a point must be the canvas (no overlay swallowing taps). */
async function hitIsCanvas(page: Page, p: { x: number; y: number }): Promise<boolean> {
  return page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName === 'CANVAS', p);
}

async function pageStable(page: Page): Promise<{ scale: number; sx: number; sy: number; overflowX: boolean }> {
  return page.evaluate(() => ({
    scale: window.visualViewport?.scale ?? 1,
    sx: window.scrollX,
    sy: window.scrollY,
    overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
  }));
}

for (const prof of PROFILES) {
  test.describe(`real taps ${prof.name}`, () => {
    test.use({
      viewport: { width: prof.width, height: prof.height },
      hasTouch: true,
      isMobile: true,
      userAgent: devices['Pixel 7'].userAgent,
      deviceScaleFactor: 2,
    });

    test('tapping the floor moves the boy; tapping an object opens actions; no zoom or scroll', async ({ page }) => {
      test.setTimeout(90000);
      await enterRoom(page);

      // touch-action / overscroll audit on the surfaces that receive touches
      const css = await page.evaluate((sel) => {
        const canvas = document.querySelector(sel) as HTMLElement;
        const room = document.querySelector('[data-room-screen]') as HTMLElement;
        return {
          canvasTouch: getComputedStyle(canvas).touchAction,
          roomTouch: getComputedStyle(room).touchAction,
          overscroll: getComputedStyle(document.documentElement).overscrollBehaviorY,
          bodyOverscroll: getComputedStyle(document.body).overscrollBehaviorY,
        };
      }, CANVAS);
      expect(['none', 'manipulation']).toContain(css.canvasTouch);
      expect(['none', 'manipulation']).toContain(css.roomTouch);
      expect([css.overscroll, css.bodyOverscroll]).toContain('none');

      // floor tap: nothing covers the canvas there, and the boy walks
      const floor = await roomToClient(page, 200, 150);
      expect(await hitIsCanvas(page, floor)).toBe(true);
      await page.touchscreen.tap(floor.x, floor.y);
      await expect
        .poll(async () => {
          const p = await savedPos(page);
          return p ? Math.hypot(p.x - SPAWN.x, p.y - SPAWN.y) : 0;
        }, { timeout: 15000 })
        .toBeGreaterThan(20);

      // object tap (wardrobe): the action bar opens once the boy arrives
      const obj = await roomToClient(page, 270, 50);
      expect(await hitIsCanvas(page, obj)).toBe(true);
      await page.touchscreen.tap(obj.x, obj.y);
      const bar = page.locator(`${ROOM} [data-action-bar]`);
      await expect(bar.locator('[data-action="search"]')).toBeVisible({ timeout: 30000 });
      await expect(bar.locator('[data-action="inspect"]')).toBeVisible();

      // action buttons are real touch targets and can be tapped
      for (const a of ['inspect', 'search']) {
        const box = await bar.locator(`[data-action="${a}"]`).boundingBox();
        expect(box!.width).toBeGreaterThanOrEqual(44);
        expect(box!.height).toBeGreaterThanOrEqual(44);
      }
      await bar.locator('[data-action="inspect"]').tap();

      const s = await pageStable(page);
      expect(s.scale).toBe(1);
      expect(s.sx).toBe(0);
      expect(s.sy).toBe(0);
      expect(s.overflowX).toBe(false);
    });

    test('double tap and swipe on the world do not zoom or scroll the page', async ({ page }) => {
      await enterRoom(page);
      const p = await roomToClient(page, 100, 140);
      await page.touchscreen.tap(p.x, p.y);
      await page.touchscreen.tap(p.x, p.y);
      await page.evaluate(() => window.scrollBy(0, 200));
      const s = await pageStable(page);
      expect(s.scale).toBe(1);
      expect(s.sx).toBe(0);
      expect(s.sy).toBe(0);
      expect(s.overflowX).toBe(false);
    });
  });
}
