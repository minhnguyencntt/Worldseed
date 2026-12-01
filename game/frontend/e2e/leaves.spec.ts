import { test, expect, type Page } from '@playwright/test';
import { VIEWPORTS } from './viewports';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCENE = '[data-region="scene"]';
const HERO = '[data-hero-scene]';
const LEAVES = '[data-tree-leaves]';
const ART_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/art');
const treeLeaves = JSON.parse(readFileSync(path.join(ART_DIR, 'tree-leaves.json'), 'utf8')) as {
  frameWidth: number;
  frameHeight: number;
  frameCount: number;
  fps: number;
};

/** Giant-tree canopy region in the 320×180 hero art (CSS pixels scale with the img). */
const TREE_AREA = { left: 160, top: 0, right: 300, bottom: 100 };

async function open(page: Page) {
  await page.goto('/');
  await expect(page.locator(HERO)).toBeVisible();
  await expect(page.locator(LEAVES)).toBeVisible();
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

test.describe('tree leaves art files', () => {
  test('sheet, prompt and json exist; sheet under 300 KB', () => {
    const sheet = path.join(ART_DIR, 'tree-leaves.webp');
    const prompt = path.join(ART_DIR, 'tree-leaves.prompt.txt');
    const json = path.join(ART_DIR, 'tree-leaves.json');
    expect(statSync(sheet).isFile()).toBe(true);
    expect(statSync(prompt).isFile()).toBe(true);
    expect(statSync(json).isFile()).toBe(true);
    expect(statSync(sheet).size).toBeLessThan(300 * 1024);
    expect(readFileSync(prompt, 'utf8').trim().length).toBeGreaterThan(20);
    expect(treeLeaves.frameCount).toBeGreaterThanOrEqual(4);
    expect(treeLeaves.frameCount).toBeLessThanOrEqual(6);
    expect(treeLeaves.frameWidth).toBeGreaterThan(0);
    expect(treeLeaves.frameHeight).toBeGreaterThan(0);
    expect(treeLeaves.fps).toBeGreaterThan(0);
  });
});

test.describe('tree leaves with motion allowed', () => {
  test.use({ viewport: { width: 1366, height: 768 }, reducedMotion: 'no-preference' });

  test('sprite frame changes over time', async ({ page }) => {
    await open(page);
    const leaves = page.locator(LEAVES);
    await expect(leaves).toHaveAttribute('data-frame', '0');
    const period = Math.ceil(1000 / treeLeaves.fps) + 50;
    await expect
      .poll(async () => leaves.getAttribute('data-frame'), {
        timeout: period * (treeLeaves.frameCount + 2),
      })
      .not.toBe('0');
    const { frame, pos } = await leaves.evaluate((el) => ({
      frame: Number(el.getAttribute('data-frame')),
      pos: getComputedStyle(el).backgroundPositionX,
    }));
    expect(parseFloat(pos)).toBeCloseTo((frame / (treeLeaves.frameCount - 1)) * 100, 1);
  });
});

test.describe('tree leaves with reduced motion', () => {
  test.use({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });

  test('stays on frame 0', async ({ page }) => {
    await open(page);
    const leaves = page.locator(LEAVES);
    await expect(leaves).toHaveAttribute('data-frame', '0');
    const period = Math.ceil(1000 / treeLeaves.fps) * (treeLeaves.frameCount + 2);
    await page.waitForTimeout(period);
    await expect(leaves).toHaveAttribute('data-frame', '0');
  });
});

const BOUND_SIZES = [
  { name: 'mobile', width: 320, height: 568 },
  { name: 'desktop', width: 1366, height: 768 },
  ...VIEWPORTS.filter((v) => v.name === 'modern-mobile' || v.name === 'large-desktop').map((v) => ({
    name: v.name,
    width: v.width,
    height: v.height,
  })),
];

for (const size of BOUND_SIZES) {
  test.describe(`tree leaves bounds at ${size.name} ${size.width}x${size.height}`, () => {
    test.use({ viewport: { width: size.width, height: size.height }, reducedMotion: 'no-preference' });

    test('stays inside the tree area of the hero scene', async ({ page }) => {
      await open(page);
      const scene = await box(page, SCENE);
      const leaves = await box(page, LEAVES);
      expect(leaves.width).toBeGreaterThan(0);
      expect(leaves.height).toBeGreaterThan(0);
      expect(leaves.x).toBeGreaterThanOrEqual(scene.x - 0.5);
      expect(leaves.y).toBeGreaterThanOrEqual(scene.y - 0.5);
      expect(leaves.x + leaves.width).toBeLessThanOrEqual(scene.x + scene.width + 0.5);
      expect(leaves.y + leaves.height).toBeLessThanOrEqual(scene.y + scene.height + 0.5);

      const hero = await box(page, HERO);
      const scaleX = hero.width / 320;
      const scaleY = hero.height / 180;
      const tree = {
        x: hero.x + TREE_AREA.left * scaleX,
        y: hero.y + TREE_AREA.top * scaleY,
        width: (TREE_AREA.right - TREE_AREA.left) * scaleX,
        height: (TREE_AREA.bottom - TREE_AREA.top) * scaleY,
      };
      expect(leaves.x).toBeGreaterThanOrEqual(tree.x - 0.5);
      expect(leaves.y).toBeGreaterThanOrEqual(tree.y - 0.5);
      expect(leaves.x + leaves.width).toBeLessThanOrEqual(tree.x + tree.width + 0.5);
      expect(leaves.y + leaves.height).toBeLessThanOrEqual(tree.y + tree.height + 0.5);

      const title = page.locator('[data-region="title"]');
      const dialogue = page.locator('[data-region="dialogue"]');
      const button = page.locator('[data-region="button"]');
      for (const hud of [title, dialogue, button]) {
        const hb = await hud.boundingBox();
        if (!hb) continue;
        const overlapX = Math.min(leaves.x + leaves.width, hb.x + hb.width) - Math.max(leaves.x, hb.x);
        const overlapY = Math.min(leaves.y + leaves.height, hb.y + hb.height) - Math.max(leaves.y, hb.y);
        expect(overlapX <= 0 || overlapY <= 0).toBe(true);
      }

      const rendering = await page.locator(LEAVES).evaluate((el) => getComputedStyle(el).imageRendering);
      expect(['pixelated', 'crisp-edges']).toContain(rendering);
    });
  });
}
