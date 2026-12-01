import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VIEWPORTS } from './viewports';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SHOTS_DIR = path.join(__dirname,'screenshots');

// Main regions: header (title), scene viewport, dialogue box, action zone (button).
const REGIONS = {
  header: '[data-region="title"]',
  scene: '[data-region="scene"]',
  dialogue: '[data-region="dialogue"]',
  action: '[data-region="button"]',
} as const;

test('the spec covers the 8 required viewports', () => {
  const sizes = VIEWPORTS.map((v) => `${v.width}x${v.height}`);
  expect(sizes).toEqual([
    '320x568',
    '375x667',
    '390x844',
    '430x932',
    '768x1024',
    '1366x768',
    '1920x1080',
    '844x390',
  ]);
});

for (const vp of VIEWPORTS) {
  const size = `${vp.width}x${vp.height}`;
  test.describe(`start screen at ${size}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('screenshot saved, no console errors, no overflow, no overlap, no page scroll', async ({ page }) => {
      const errors: string[] = [];
      page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
      });
      page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

      await page.goto('/');
      for (const sel of Object.values(REGIONS)) {
        await expect(page.locator(sel).first()).toBeVisible();
      }
      await expect(page.locator('[data-region="button"] button').first()).toBeVisible();
      // wait until fonts and the hero art are loaded
      await page.evaluate(() => document.fonts.ready);
      await page.waitForFunction(() => {
        const img = document.querySelector<HTMLImageElement>('[data-hero-scene]');
        return !img || (img.complete && img.naturalWidth > 0);
      });

      // skip the typewriter dialogue (any key shows the whole text), then let it settle
      await page.keyboard.press('x');
      await page.waitForTimeout(100);

      mkdirSync(SHOTS_DIR, { recursive: true });
      const file = path.join(SHOTS_DIR, `start-${size}.png`);
      await page.screenshot({ path: file });

      const geo = await page.evaluate((regions) => {
        const doc = document.documentElement;
        const rects: Record<string, { left: number; top: number; right: number; bottom: number }> = {};
        for (const [name, sel] of Object.entries(regions)) {
          const el = document.querySelector(sel);
          if (!el) continue;
          const r = el.getBoundingClientRect();
          rects[name] = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
        }
        return {
          scrollWidth: doc.scrollWidth,
          clientWidth: doc.clientWidth,
          scrollHeight: doc.scrollHeight,
          clientHeight: doc.clientHeight,
          bodyScrollHeight: document.body.scrollHeight,
          bodyScrollWidth: document.body.scrollWidth,
          vw: window.innerWidth,
          vh: window.innerHeight,
          rects,
        };
      }, REGIONS);

      expect(errors, 'console and page errors').toEqual([]);

      expect(geo.scrollWidth, 'no horizontal overflow').toBeLessThanOrEqual(geo.clientWidth);
      expect(geo.bodyScrollWidth, 'no horizontal overflow on body').toBeLessThanOrEqual(geo.clientWidth);
      expect(geo.scrollHeight, 'no page scroll').toBeLessThanOrEqual(geo.clientHeight);
      expect(geo.bodyScrollHeight, 'no page scroll on body').toBeLessThanOrEqual(geo.clientHeight);

      const names = Object.keys(REGIONS);
      expect(Object.keys(geo.rects).sort(), 'all main regions found').toEqual([...names].sort());

      for (const [name, r] of Object.entries(geo.rects)) {
        expect(r.right - r.left, `${name} has width`).toBeGreaterThan(0);
        expect(r.bottom - r.top, `${name} has height`).toBeGreaterThan(0);
        expect(r.left, `${name} inside viewport (left)`).toBeGreaterThanOrEqual(-0.5);
        expect(r.top, `${name} inside viewport (top)`).toBeGreaterThanOrEqual(-0.5);
        expect(r.right, `${name} inside viewport (right)`).toBeLessThanOrEqual(geo.vw + 0.5);
        expect(r.bottom, `${name} inside viewport (bottom)`).toBeLessThanOrEqual(geo.vh + 0.5);
      }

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
      expect(overlaps, 'no overlap among main regions').toEqual([]);

      const btn = await page.locator('[data-region="button"] button').first().boundingBox();
      expect(btn, 'button has a box').not.toBeNull();
      expect(btn!.width, 'button width >= 44').toBeGreaterThanOrEqual(44);
      expect(btn!.height, 'button height >= 44').toBeGreaterThanOrEqual(44);
      expect(btn!.x, 'button inside viewport (left)').toBeGreaterThanOrEqual(-0.5);
      expect(btn!.y, 'button inside viewport (top)').toBeGreaterThanOrEqual(-0.5);
      expect(btn!.x + btn!.width, 'button inside viewport (right)').toBeLessThanOrEqual(geo.vw + 0.5);
      expect(btn!.y + btn!.height, 'button inside viewport (bottom)').toBeLessThanOrEqual(geo.vh + 0.5);
    });
  });
}
