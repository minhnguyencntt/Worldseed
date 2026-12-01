import { test, expect, type Page } from '@playwright/test';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCENE = '[data-region="scene"]';
const FRAME = '[data-scene-frame]';
const HERO = '[data-hero-scene]';
const CLOUD = '[data-clouds]';
const TITLE = '[data-region="title"]';
const DIALOGUE = '[data-region="dialogue"]';
const BUTTON = '[data-region="button"]';

const ART_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/art');
const clouds = JSON.parse(readFileSync(path.join(ART_DIR, 'clouds.json'), 'utf8')) as {
  frameWidth: number;
  frameHeight: number;
  frameCount: number;
  fps: number;
};

async function open(page: Page) {
  await page.goto('/');
  await expect(page.locator(HERO)).toBeVisible();
  await expect(page.locator(CLOUD)).toBeVisible();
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

const overlaps = (
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
) => {
  const ox = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return ox > 0 && oy > 0;
};

test.describe('clouds art files', () => {
  test('sheet, prompt and json exist; sheet under 300 KB', () => {
    const sheet = path.join(ART_DIR, 'clouds.webp');
    const prompt = path.join(ART_DIR, 'clouds.prompt.txt');
    const json = path.join(ART_DIR, 'clouds.json');
    expect(statSync(sheet).isFile()).toBe(true);
    expect(statSync(prompt).isFile()).toBe(true);
    expect(statSync(json).isFile()).toBe(true);
    expect(statSync(sheet).size).toBeLessThan(300 * 1024);
    expect(readFileSync(prompt, 'utf8').trim().length).toBeGreaterThan(20);
    expect(clouds.frameCount).toBeGreaterThanOrEqual(2);
    expect(clouds.frameWidth).toBeGreaterThan(0);
    expect(clouds.frameHeight).toBeGreaterThan(0);
    expect(clouds.fps).toBeGreaterThan(0);
  });
});

test.describe('clouds with motion allowed', () => {
  test.use({ viewport: { width: 1366, height: 768 }, reducedMotion: 'no-preference' });

  test('position changes over time and stays in the scene frame', async ({ page }) => {
    await open(page);
    const cloud = page.locator(CLOUD);
    const first = await box(page, CLOUD);
    await expect
      .poll(async () => {
        const b = await cloud.boundingBox();
        if (!b) return first.x;
        return b.x;
      }, { timeout: 3000 })
      .not.toBeCloseTo(first.x, 0);

    const second = await box(page, CLOUD);
    expect(Math.abs(second.x - first.x) + Math.abs(second.y - first.y)).toBeGreaterThan(0.5);

    const frame = await box(page, FRAME);
    for (const pos of [first, second]) {
      expect(pos.x).toBeGreaterThanOrEqual(frame.x - 0.5);
      expect(pos.y).toBeGreaterThanOrEqual(frame.y - 0.5);
      expect(pos.x + pos.width).toBeLessThanOrEqual(frame.x + frame.width + 0.5);
      expect(pos.y + pos.height).toBeLessThanOrEqual(frame.y + frame.height + 0.5);
    }

    const rendering = await cloud.evaluate((el) => getComputedStyle(el).imageRendering);
    expect(['pixelated', 'crisp-edges']).toContain(rendering);
  });
});

test.describe('clouds with reduced motion', () => {
  test.use({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });

  test('position does not change', async ({ page }) => {
    await open(page);
    const first = await box(page, CLOUD);
    await page.waitForTimeout(1500);
    const second = await box(page, CLOUD);
    expect(second.x).toBeCloseTo(first.x, 1);
    expect(second.y).toBeCloseTo(first.y, 1);
  });
});

const VIEW_SIZES = [
  { name: 'mobile-320', width: 320, height: 568 },
  { name: 'mobile-390', width: 390, height: 844 },
  { name: 'desktop', width: 1366, height: 768 },
];

for (const size of VIEW_SIZES) {
  test.describe(`clouds bounds at ${size.name} ${size.width}x${size.height}`, () => {
    test.use({ viewport: { width: size.width, height: size.height }, reducedMotion: 'no-preference' });

    test('stays inside the scene frame and does not overlap HUD or dialogue', async ({ page }) => {
      await open(page);
      const scene = await box(page, SCENE);
      const frame = await box(page, FRAME);
      const cloud = await box(page, CLOUD);

      expect(cloud.width).toBeGreaterThan(0);
      expect(cloud.height).toBeGreaterThan(0);
      expect(cloud.x).toBeGreaterThanOrEqual(scene.x - 0.5);
      expect(cloud.y).toBeGreaterThanOrEqual(scene.y - 0.5);
      expect(cloud.x + cloud.width).toBeLessThanOrEqual(scene.x + scene.width + 0.5);
      expect(cloud.y + cloud.height).toBeLessThanOrEqual(scene.y + scene.height + 0.5);

      expect(cloud.x).toBeGreaterThanOrEqual(frame.x - 0.5);
      expect(cloud.y).toBeGreaterThanOrEqual(frame.y - 0.5);
      expect(cloud.x + cloud.width).toBeLessThanOrEqual(frame.x + frame.width + 0.5);
      expect(cloud.y + cloud.height).toBeLessThanOrEqual(frame.y + frame.height + 0.5);

      for (const sel of [TITLE, DIALOGUE, BUTTON]) {
        const hud = await page.locator(sel).boundingBox();
        if (!hud) continue;
        expect(overlaps(cloud, hud)).toBe(false);
      }
    });
  });
}
