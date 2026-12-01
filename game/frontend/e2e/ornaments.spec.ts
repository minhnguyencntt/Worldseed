import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VIEWPORTS } from './viewports';
import { findHorizontalOverflow } from './geometry';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const artDir = path.resolve(__dirname, '../src/art');
const ORNAMENT = '[data-ornament]';
const REGIONS = {
  title: '[data-region="title"]',
  scene: '[data-region="scene"]',
  dialogue: '[data-region="dialogue"]',
  button: '[data-region="button"]',
} as const;

type Box = { x: number; y: number; width: number; height: number };

const intersects = (a: Box, b: Box) => {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0.5 && h > 0.5;
};

async function box(page: Page, sel: string): Promise<Box> {
  const b = await page.locator(sel).first().boundingBox();
  expect(b, `${sel} should be rendered`).not.toBeNull();
  return b!;
}

async function safeAreaInsets(page: Page) {
  return page.evaluate(() => {
    const p = document.createElement('div');
    p.style.cssText =
      'position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    document.body.appendChild(p);
    const cs = getComputedStyle(p);
    const r = {
      t: parseFloat(cs.paddingTop) || 0,
      r: parseFloat(cs.paddingRight) || 0,
      b: parseFloat(cs.paddingBottom) || 0,
      l: parseFloat(cs.paddingLeft) || 0,
    };
    p.remove();
    return r;
  });
}

test.describe('corner ornament art', () => {
  test('webp and prompt exist under 300 KB with no-text prompt', () => {
    const webp = path.join(artDir, 'corner-ornament.webp');
    const promptPath = path.join(artDir, 'corner-ornament.prompt.txt');
    expect(fs.existsSync(webp)).toBe(true);
    expect(fs.existsSync(promptPath)).toBe(true);
    expect(fs.statSync(webp).size).toBeGreaterThan(0);
    expect(fs.statSync(webp).size).toBeLessThan(300 * 1024);
    const prompt = fs.readFileSync(promptPath, 'utf8').toLowerCase();
    expect(prompt).toContain('fantasy pixel art');
    expect(prompt).toContain('no text');
  });
});

const CASES = (() => {
  const seen = new Set<string>();
  const out: Array<{ name: string; w: number; h: number }> = [];
  for (const v of VIEWPORTS) {
    for (const [w, h] of [
      [Math.min(v.width, v.height), Math.max(v.width, v.height)],
      [Math.max(v.width, v.height), Math.min(v.width, v.height)],
    ] as const) {
      const key = `${w}x${h}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ name: key, w, h });
    }
  }
  return out;
})();

for (const { name, w, h } of CASES) {
  test.describe(`ornaments at ${name}`, () => {
    test.use({ viewport: { width: w, height: h } });

    test('four generated ornaments stay inside the safe area and clear the regions', async ({
      page,
    }, testInfo) => {
        await page.goto('/');
        const ornaments = page.locator(ORNAMENT);
        await expect(ornaments).toHaveCount(4);
        await page.waitForFunction(() => {
          const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('[data-ornament]'));
          return imgs.length === 4 && imgs.every((img) => img.complete && img.naturalWidth > 0);
        });

        // generated <img>, not CSS placeholder borders
        for (let i = 0; i < 4; i++) {
          const tag = await ornaments.nth(i).evaluate((el) => el.tagName);
          expect(tag).toBe('IMG');
          const rendering = await ornaments.nth(i).evaluate((el) => getComputedStyle(el).imageRendering);
          expect(['pixelated', 'crisp-edges']).toContain(rendering);
        }

        const insets = await safeAreaInsets(page);
        const regionBoxes: Record<string, Box> = {};
        for (const [name, sel] of Object.entries(REGIONS)) {
          regionBoxes[name] = await box(page, sel);
        }

        for (let i = 0; i < 4; i++) {
          const o = (await ornaments.nth(i).boundingBox())!;
          expect(o.width).toBeGreaterThan(0);
          expect(o.height).toBeGreaterThan(0);
          expect(o.x).toBeGreaterThanOrEqual(insets.l - 0.5);
          expect(o.y).toBeGreaterThanOrEqual(insets.t - 0.5);
          expect(o.x + o.width).toBeLessThanOrEqual(w - insets.r + 0.5);
          expect(o.y + o.height).toBeLessThanOrEqual(h - insets.b + 0.5);

          for (const [name, r] of Object.entries(regionBoxes)) {
            expect(intersects(o, r), `ornament overlaps ${name}`).toBe(false);
          }
        }

        const overflow = await findHorizontalOverflow(page);
        expect(overflow.documentOverflow).toBe(false);
        expect(overflow.offenders).toEqual([]);

        const shot = path.join(testInfo.outputDir, `ornament-${w}x${h}.png`);
        await page.screenshot({ path: shot, fullPage: true });
        // also drop a few evidence shots at the repo root for the ticket
        if (
          (w === 320 && h === 568) ||
          (w === 390 && h === 844) ||
          (w === 844 && h === 390) ||
          (w === 1366 && h === 768)
        ) {
          await page.screenshot({
            path: path.resolve(__dirname, `../../../ornament-${w}x${h}.png`),
            fullPage: true,
          });
        }
      });
  });
}
