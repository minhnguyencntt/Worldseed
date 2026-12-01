import { test, expect, type Page } from '@playwright/test';
import { findHorizontalOverflow } from './geometry';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REGION = '[data-region="button"]';
const BUTTON = `${REGION} button`;
const SPARKLES = '[data-sparkles]';
const START_EVENT = 'worldseed:start';
const ART_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/art');
const sparkles = JSON.parse(readFileSync(path.join(ART_DIR, 'sparkles.json'), 'utf8')) as {
  frameWidth: number;
  frameHeight: number;
  frameCount: number;
  fps: number;
};

async function open(page: Page) {
  await page.goto('/');
  await expect(page.locator(BUTTON)).toBeVisible();
  await expect(page.locator(SPARKLES)).toBeVisible();
  await page.evaluate((evt) => {
    const w = window as unknown as { __starts: number };
    w.__starts = 0;
    window.addEventListener(evt, () => {
      w.__starts += 1;
    });
  }, START_EVENT);
}

const starts = (page: Page) => page.evaluate(() => (window as unknown as { __starts: number }).__starts);

const box = async (page: Page, sel: string) => {
  const b = await page.locator(sel).first().boundingBox();
  expect(b, `${sel} should have a box`).not.toBeNull();
  return b!;
};

test.describe('sparkles art files', () => {
  test('sheet, prompt and json exist; sheet under 300 KB', () => {
    const sheet = path.join(ART_DIR, 'sparkles.webp');
    const prompt = path.join(ART_DIR, 'sparkles.prompt.txt');
    const json = path.join(ART_DIR, 'sparkles.json');
    expect(statSync(sheet).isFile()).toBe(true);
    expect(statSync(prompt).isFile()).toBe(true);
    expect(statSync(json).isFile()).toBe(true);
    expect(statSync(sheet).size).toBeLessThan(300 * 1024);
    expect(readFileSync(prompt, 'utf8').trim().length).toBeGreaterThan(20);
    expect(sparkles.frameCount).toBeGreaterThanOrEqual(2);
    expect(sparkles.frameCount).toBeLessThanOrEqual(8);
    expect(sparkles.frameWidth).toBeGreaterThan(0);
    expect(sparkles.frameHeight).toBeGreaterThan(0);
    expect(sparkles.fps).toBeGreaterThan(0);
  });
});

test.describe('sparkles with motion allowed', () => {
  test.use({ viewport: { width: 1366, height: 768 }, reducedMotion: 'no-preference' });

  test('frame changes and a click still starts the adventure', async ({ page }) => {
    await open(page);
    const el = page.locator(SPARKLES);
    await expect(el).toHaveAttribute('data-frame', '0');
    const period = Math.ceil(1000 / sparkles.fps) + 50;
    await expect
      .poll(async () => el.getAttribute('data-frame'), {
        timeout: period * (sparkles.frameCount + 2),
      })
      .not.toBe('0');
    const { frame, pos, pe, rendering } = await el.evaluate((node) => {
      const s = getComputedStyle(node);
      return {
        frame: Number(node.getAttribute('data-frame')),
        pos: s.backgroundPositionX,
        pe: s.pointerEvents,
        rendering: s.imageRendering,
      };
    });
    expect(parseFloat(pos)).toBeCloseTo((frame / (sparkles.frameCount - 1)) * 100, 1);
    expect(pe).toBe('none');
    expect(['pixelated', 'crisp-edges']).toContain(rendering);

    await page.locator(BUTTON).click();
    await expect.poll(() => starts(page)).toBe(1);
    await page.screenshot({ path: 'sparkle-1366x768.png', fullPage: true });
  });
});

test.describe('sparkles with reduced motion', () => {
  test.use({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });

  test('stays on frame 0', async ({ page }) => {
    await open(page);
    const el = page.locator(SPARKLES);
    await expect(el).toHaveAttribute('data-frame', '0');
    const period = Math.ceil(1000 / sparkles.fps) * (sparkles.frameCount + 2);
    await page.waitForTimeout(period);
    await expect(el).toHaveAttribute('data-frame', '0');
    await page.screenshot({ path: 'sparkle-reduced.png', fullPage: true });
  });
});

const VIEW_CHECKS = [
  { name: 'compact-phone', width: 320, height: 568 },
  { name: 'modern-phone', width: 390, height: 844 },
  { name: 'desktop', width: 1366, height: 768 },
];

for (const size of VIEW_CHECKS) {
  test.describe(`sparkles layout at ${size.name} ${size.width}x${size.height}`, () => {
    test.use({ viewport: { width: size.width, height: size.height }, reducedMotion: 'no-preference' });

    test('button stays 44x44, sparkles do not block or overflow', async ({ page }) => {
      await open(page);
      const btn = await box(page, BUTTON);
      expect(btn.width).toBeGreaterThanOrEqual(44);
      expect(btn.height).toBeGreaterThanOrEqual(44);

      const spark = await box(page, SPARKLES);
      expect(spark.width).toBeGreaterThan(0);
      expect(spark.height).toBeGreaterThan(0);

      const region = await box(page, REGION);
      // Sparkles may sit slightly outside the gold fill but stay in the button region.
      expect(spark.x).toBeGreaterThanOrEqual(region.x - 1);
      expect(spark.y).toBeGreaterThanOrEqual(region.y - 1);
      expect(spark.x + spark.width).toBeLessThanOrEqual(region.x + region.width + 1);
      expect(spark.y + spark.height).toBeLessThanOrEqual(region.y + region.height + 1);

      const title = await box(page, '[data-region="title"]');
      const dialogue = await box(page, '[data-region="dialogue"]');
      for (const other of [title, dialogue]) {
        const overlapX = Math.min(spark.x + spark.width, other.x + other.width) - Math.max(spark.x, other.x);
        const overlapY = Math.min(spark.y + spark.height, other.y + other.height) - Math.max(spark.y, other.y);
        expect(overlapX <= 0 || overlapY <= 0).toBe(true);
      }

      expect(await findHorizontalOverflow(page)).toEqual({ documentOverflow: false, offenders: [] });
      const docScroll = await page.evaluate(() => ({
        x: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        body: document.body.scrollWidth > document.body.clientWidth + 1,
      }));
      expect(docScroll.x || docScroll.body).toBe(false);

      await page.screenshot({
        path: `sparkle-${size.width}x${size.height}.png`,
        fullPage: true,
      });
    });
  });
}
