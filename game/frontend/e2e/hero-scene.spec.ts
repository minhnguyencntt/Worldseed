import { test, expect, type Page } from '@playwright/test';
import { findHorizontalOverflow } from './geometry';
import { waitForLayoutSettled } from './settle';

// Markup contract for the framed hero scene on the start screen:
//   [data-region="scene"] holds a wooden frame (.frame, with [data-frame-content] and four
//   [data-frame-corner] metal corners) that wraps the hero scene element [data-hero-scene]
//   (the hero-scene art, 320:180, rendered with image-rendering pixelated / crisp-edges).
const FRAME = '[data-region="scene"] .frame';
const CONTENT = `${FRAME} [data-frame-content]`;
const SCENE = '[data-hero-scene]';
const OTHERS = {
  title: '[data-region="title"]',
  dialogue: '[data-region="dialogue"]',
  button: '[data-region="button"]',
};

const SIZES = [
  { width: 390, height: 844 },
  { width: 1366, height: 768 },
  { width: 320, height: 568 },
  { width: 375, height: 667 },
  { width: 768, height: 1024 },
  { width: 1920, height: 1080 },
];

async function open(page: Page) {
  await page.goto('/');
  await expect(page.locator(SCENE)).toBeVisible();
  // wait for the art to finish loading
  await page.waitForFunction((sel) => {
    const el = document.querySelector(sel);
    if (!el) return false;
    if (el instanceof HTMLImageElement) return el.complete && el.naturalWidth > 0;
    return true;
  }, SCENE);
}

const box = async (page: Page, sel: string) => {
  await waitForLayoutSettled(page);
  const b = await page.locator(sel).first().boundingBox();
  expect(b, `${sel} should have a box`).not.toBeNull();
  return b!;
};

for (const size of SIZES) {
  test.describe(`hero scene at ${size.width}x${size.height}`, () => {
    test.use({ viewport: size });

    test('sits inside the wooden frame with metal corners', async ({ page }) => {
      await open(page);
      await expect(page.locator(FRAME)).toHaveCount(1);
      await expect(page.locator(`${FRAME} [data-frame-corner]`)).toHaveCount(4);
      await expect(page.locator(`${CONTENT} ${SCENE}`)).toHaveCount(1);
      const frame = await box(page, FRAME);
      const scene = await box(page, SCENE);
      expect(scene.x).toBeGreaterThanOrEqual(frame.x - 0.5);
      expect(scene.y).toBeGreaterThanOrEqual(frame.y - 0.5);
      expect(scene.x + scene.width).toBeLessThanOrEqual(frame.x + frame.width + 0.5);
      expect(scene.y + scene.height).toBeLessThanOrEqual(frame.y + frame.height + 0.5);
    });

    test('has a 320:180 ratio and is rendered crisp', async ({ page }) => {
      await open(page);
      const scene = await box(page, SCENE);
      expect(scene.width).toBeGreaterThan(0);
      expect(Math.abs(scene.width / scene.height - 320 / 180)).toBeLessThan(0.02);
      await waitForLayoutSettled(page);
      const rendering = await page.locator(SCENE).evaluate((el) => getComputedStyle(el).imageRendering);
      expect(['pixelated', 'crisp-edges']).toContain(rendering);
      // integer scaling whenever the art is shown at 1x or larger
      if (scene.width >= 320) expect(scene.width % 320).toBeLessThan(0.01);
    });

    test('covers at least 90% of its frame without horizontal overflow', async ({ page }) => {
      await open(page);
      const frame = await box(page, FRAME);
      const scene = await box(page, SCENE);
      const coverage = (scene.width * scene.height) / (frame.width * frame.height);
      expect(coverage, `hero covers ${(coverage * 100).toFixed(1)}% of its frame`).toBeGreaterThanOrEqual(0.9);
      await waitForLayoutSettled(page);
      const sw = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
      }));
      expect(sw.scroll).toBeLessThanOrEqual(size.width);
      expect(sw.scroll).toBeLessThanOrEqual(sw.client);
    });

    test('overlaps none of the title, dialogue or button', async ({ page }) => {
      await open(page);
      const scene = await box(page, SCENE);
      for (const [name, sel] of Object.entries(OTHERS)) {
        const o = await box(page, sel);
        const w = Math.min(scene.x + scene.width, o.x + o.width) - Math.max(scene.x, o.x);
        const h = Math.min(scene.y + scene.height, o.y + o.height) - Math.max(scene.y, o.y);
        expect(w > 0.5 && h > 0.5, `scene overlaps ${name}`).toBe(false);
      }
    });

    test('has no horizontal overflow', async ({ page }) => {
      await open(page);
      await waitForLayoutSettled(page);
      const sw = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
      }));
      expect(sw.scroll).toBeLessThanOrEqual(sw.client);
      await waitForLayoutSettled(page);
      const report = await findHorizontalOverflow(page);
      expect(report.documentOverflow).toBe(false);
    });
  });
}
