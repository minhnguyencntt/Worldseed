import { test, expect, type Page } from '@playwright/test';
import { VIEWPORTS } from './viewports';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCENE = '[data-region="scene"]';
const HERO = '[data-hero-scene]';
// The start-boy sprite, found by the image it draws (as an <img> or as a CSS background).
const BOY = '[style*="start-boy"], img[src*="start-boy"]';
const ART_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/art');
const boyIdle = JSON.parse(readFileSync(path.join(ART_DIR, 'start-boy.json'), 'utf8')) as {
  frameWidth: number;
  frameHeight: number;
  frameCount: number;
  fps: number;
};

async function open(page: Page) {
  await page.goto('/');
  await expect(page.locator(HERO)).toBeVisible();
  await expect(page.locator(BOY)).toBeVisible();
  await page.waitForFunction((sel) => {
    const el = document.querySelector(sel);
    return el instanceof HTMLImageElement && el.complete && el.naturalWidth > 0;
  }, HERO);
}

const box = async (page: Page, sel: string) => {
  const b = await page.locator(sel).first().boundingBox();
  expect(b, `${sel} should have a box`).not.toBeNull();
  return b!;
};

test.describe('start boy art files', () => {
  test('sheet, prompt and json exist; sheet under 300 KB', () => {
    const sheet = path.join(ART_DIR, 'start-boy.png');
    const prompt = path.join(ART_DIR, 'start-boy.prompt.txt');
    const json = path.join(ART_DIR, 'start-boy.json');
    expect(statSync(sheet).isFile()).toBe(true);
    expect(statSync(prompt).isFile()).toBe(true);
    expect(statSync(json).isFile()).toBe(true);
    expect(statSync(sheet).size).toBeLessThan(300 * 1024);
    expect(readFileSync(prompt, 'utf8').trim().length).toBeGreaterThan(20);
    expect(boyIdle.frameCount).toBeGreaterThanOrEqual(2);
    expect(boyIdle.frameCount).toBeLessThanOrEqual(4);
    expect(boyIdle.frameWidth).toBeGreaterThan(0);
    expect(boyIdle.frameHeight).toBeGreaterThan(0);
    expect(boyIdle.fps).toBeGreaterThan(0);
  });
});

test.describe('boy idle with motion allowed', () => {
  test.use({ viewport: { width: 1366, height: 768 }, reducedMotion: 'no-preference' });

  test('sprite frame changes over time', async ({ page }) => {
    await open(page);
    const boy = page.locator(BOY);
    await expect(boy).toHaveAttribute('data-frame', '0');
    const period = Math.ceil(1000 / boyIdle.fps) + 50;
    await expect
      .poll(async () => boy.getAttribute('data-frame'), { timeout: period * (boyIdle.frameCount + 2) })
      .not.toBe('0');
    // The rendered offset must follow the frame: i / (N - 1) of the sheet, never past it.
    const { frame, pos } = await boy.evaluate((el) => ({
      frame: Number(el.getAttribute('data-frame')),
      pos: getComputedStyle(el).backgroundPositionX,
    }));
    expect(parseFloat(pos)).toBeCloseTo((frame / (boyIdle.frameCount - 1)) * 100, 1);
  });
});

test.describe('boy idle with reduced motion', () => {
  test.use({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });

  test('stays on frame 0', async ({ page }) => {
    await open(page);
    const boy = page.locator(BOY);
    await expect(boy).toHaveAttribute('data-frame', '0');
    const period = Math.ceil(1000 / boyIdle.fps) * (boyIdle.frameCount + 2);
    await page.waitForTimeout(period);
    await expect(boy).toHaveAttribute('data-frame', '0');
  });
});

const BOUND_SIZES = (() => {
  const seen = new Set<string>();
  const out: { name: string; width: number; height: number }[] = [];
  for (const v of VIEWPORTS) {
    for (const orientation of ['portrait', 'landscape'] as const) {
      const width = orientation === 'portrait' ? Math.min(v.width, v.height) : Math.max(v.width, v.height);
      const height = orientation === 'portrait' ? Math.max(v.width, v.height) : Math.min(v.width, v.height);
      const key = `${width}x${height}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ name: `${v.name}-${orientation}`, width, height });
    }
  }
  return out;
})();

for (const size of BOUND_SIZES) {
  test.describe(`boy idle bounds at ${size.name} ${size.width}x${size.height}`, () => {
    test.use({ viewport: { width: size.width, height: size.height }, reducedMotion: 'no-preference' });

    test('stays aligned inside the scene', async ({ page }) => {
      await open(page);
      const scene = await box(page, SCENE);
      const boy = await box(page, BOY);
      expect(boy.width).toBeGreaterThan(0);
      expect(boy.height).toBeGreaterThan(0);
      expect(boy.x).toBeGreaterThanOrEqual(scene.x - 0.5);
      expect(boy.y).toBeGreaterThanOrEqual(scene.y - 0.5);
      expect(boy.x + boy.width).toBeLessThanOrEqual(scene.x + scene.width + 0.5);
      expect(boy.y + boy.height).toBeLessThanOrEqual(scene.y + scene.height + 0.5);

      const hero = await box(page, HERO);
      expect(boy.x).toBeGreaterThanOrEqual(hero.x - 0.5);
      expect(boy.y).toBeGreaterThanOrEqual(hero.y - 0.5);
      expect(boy.x + boy.width).toBeLessThanOrEqual(hero.x + hero.width + 0.5);
      expect(boy.y + boy.height).toBeLessThanOrEqual(hero.y + hero.height + 0.5);

      const rendering = await page.locator(BOY).evaluate((el) => getComputedStyle(el).imageRendering);
      expect(['pixelated', 'crisp-edges']).toContain(rendering);
    });
  });
}
