import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VIEWPORTS } from './viewports';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SHOTS_DIR = path.join(__dirname, 'screenshots');

const REGIONS = {
  signboard: '[data-signboard]',
  room: '[data-room-viewport]',
  dialogue: '[data-region="dialogue"]',
  button: '.start-button',
} as const;

test('the room spec covers the 8 required viewports', () => {
  const sizes = VIEWPORTS.map((v) => `${v.width}x${v.height}`).sort();
  expect(sizes).toEqual(
    ['320x568', '375x667', '390x844', '430x932', '768x1024', '844x390', '1366x768', '1920x1080'].sort(),
  );
});

for (const vp of VIEWPORTS) {
  const size = `${vp.width}x${vp.height}`;
  test.describe(`room at ${size}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('fits, no overlap, one primary button, screenshot saved', async ({ page }) => {
      await page.goto('/');
      await page.getByRole('button', { name: /start adventure/i }).click();
      await expect(page.locator('[data-room-screen]')).toBeVisible();
      await expect(page.locator('[data-start-screen]')).toHaveCount(0, { timeout: 5000 });
      await page.evaluate(() => document.fonts.ready);
      // let the Phaser canvas mount and the dialogue settle
      await expect(page.locator('[data-room-viewport] canvas').first()).toBeVisible({ timeout: 10000 });
      await page.keyboard.press('x');
      await page.waitForTimeout(300);

      mkdirSync(SHOTS_DIR, { recursive: true });
      await page.screenshot({ path: path.join(SHOTS_DIR, `room-${size}.png`) });

      const geo = await page.evaluate((regions) => {
        const doc = document.documentElement;
        const rects: Record<string, { left: number; top: number; right: number; bottom: number }> = {};
        for (const [name, sel] of Object.entries(regions)) {
          const el = document.querySelector(sel);
          if (!el) continue;
          const r = el.getBoundingClientRect();
          rects[name] = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
        }
        const visible = Array.from(document.querySelectorAll<HTMLElement>('.start-button')).filter((b) => {
          const r = b.getBoundingClientRect();
          const cs = getComputedStyle(b);
          return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
        }).length;
        return {
          scrollWidth: doc.scrollWidth,
          scrollHeight: doc.scrollHeight,
          clientWidth: doc.clientWidth,
          clientHeight: doc.clientHeight,
          bodyScrollWidth: document.body.scrollWidth,
          bodyScrollHeight: document.body.scrollHeight,
          vw: window.innerWidth,
          vh: window.innerHeight,
          visiblePrimary: visible,
          rects,
        };
      }, REGIONS);

      // (1) no page scroll
      expect(geo.scrollWidth, 'no horizontal scroll').toBeLessThanOrEqual(geo.clientWidth);
      expect(geo.scrollHeight, 'no vertical scroll').toBeLessThanOrEqual(geo.clientHeight);
      expect(geo.bodyScrollWidth, 'no horizontal scroll on body').toBeLessThanOrEqual(geo.clientWidth);
      expect(geo.bodyScrollHeight, 'no vertical scroll on body').toBeLessThanOrEqual(geo.clientHeight);

      // (2) no overlap among signboard, room, dialogue and button
      const names = Object.keys(REGIONS);
      expect(Object.keys(geo.rects).sort(), 'all regions found').toEqual([...names].sort());
      const overlaps: string[] = [];
      for (let i = 0; i < names.length; i++) {
        for (let j = i + 1; j < names.length; j++) {
          const a = geo.rects[names[i]];
          const b = geo.rects[names[j]];
          const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (w > 0.5 && h > 0.5) overlaps.push(`${names[i]} x ${names[j]}`);
        }
      }
      expect(overlaps, 'no overlap').toEqual([]);

      // (3) exactly one primary button, >= 44x44, inside the viewport
      expect(geo.visiblePrimary, 'one visible primary button').toBe(1);
      const btn = await page.locator('.start-button:visible').boundingBox();
      expect(btn, 'button has a box').not.toBeNull();
      expect(btn!.width, 'button width >= 44').toBeGreaterThanOrEqual(44);
      expect(btn!.height, 'button height >= 44').toBeGreaterThanOrEqual(44);
      expect(btn!.x).toBeGreaterThanOrEqual(-0.5);
      expect(btn!.y).toBeGreaterThanOrEqual(-0.5);
      expect(btn!.x + btn!.width).toBeLessThanOrEqual(geo.vw + 0.5);
      expect(btn!.y + btn!.height).toBeLessThanOrEqual(geo.vh + 0.5);
    });
  });
}
