import { test, expect, type Page } from '@playwright/test';

// Landscape split: the scene region sits on one side, the column (.start__panel) holding the
// title, dialogue and button sits on the other, with nothing cut off or overlapping.
const SCENE = '[data-region="scene"]';
const COLUMN = '.start__panel';
const TITLE = '[data-region="title"]';
const DIALOGUE = '[data-region="dialogue"]';
const BUTTON = '[data-region="button"] button';

const VIEWPORTS = [
  { width: 844, height: 390 },
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
];

type Rect = { left: number; top: number; right: number; bottom: number; width: number; height: number };

async function rect(page: Page, sel: string): Promise<Rect> {
  const r = await page.locator(sel).first().evaluate((el) => {
    const b = el.getBoundingClientRect();
    return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height };
  });
  expect(r.width, `${sel} has width`).toBeGreaterThan(0);
  expect(r.height, `${sel} has height`).toBeGreaterThan(0);
  return r;
}

const intersects = (a: Rect, b: Rect) =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
  Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;

for (const vp of VIEWPORTS) {
  test.describe(`landscape split at ${vp.width}x${vp.height}`, () => {
    test.use({ viewport: vp });

    test.beforeEach(async ({ page }) => {
      await page.goto('/');
      await expect(page.locator(SCENE)).toBeVisible();
      await expect(page.locator(BUTTON).first()).toBeVisible();
    });

    test('scene is beside the title/dialogue/button column', async ({ page }) => {
      const scene = await rect(page, SCENE);
      const column = await rect(page, COLUMN);
      const sceneLeft = scene.right <= column.left + 0.5;
      const sceneRight = column.right <= scene.left + 0.5;
      expect(sceneLeft || sceneRight, 'scene and column are side by side').toBe(true);
      // consistent side: the scene is on the left
      expect(sceneLeft, 'scene is left of the column').toBe(true);
      // side by side means they share vertical space
      const shared = Math.min(scene.bottom, column.bottom) - Math.max(scene.top, column.top);
      expect(shared).toBeGreaterThan(0);
      for (const sel of [TITLE, DIALOGUE, BUTTON]) {
        const r = await rect(page, sel);
        expect(r.left, `${sel} is in the column`).toBeGreaterThanOrEqual(column.left - 0.5);
        expect(r.right, `${sel} is in the column`).toBeLessThanOrEqual(column.right + 0.5);
        expect(r.left, `${sel} is right of the scene`).toBeGreaterThanOrEqual(scene.right - 0.5);
      }
    });

    test('button is fully inside the viewport and at least 44x44', async ({ page }) => {
      const b = await rect(page, BUTTON);
      expect(b.left).toBeGreaterThanOrEqual(0);
      expect(b.top).toBeGreaterThanOrEqual(0);
      expect(b.right).toBeLessThanOrEqual(vp.width);
      expect(b.bottom).toBeLessThanOrEqual(vp.height);
      expect(b.width).toBeGreaterThanOrEqual(44);
      expect(b.height).toBeGreaterThanOrEqual(44);
    });

    test('page does not scroll', async ({ page }) => {
      const s = await page.evaluate(() => ({
        sw: document.documentElement.scrollWidth,
        sh: document.documentElement.scrollHeight,
        bw: document.body.scrollWidth,
        bh: document.body.scrollHeight,
        cw: document.documentElement.clientWidth,
        ch: document.documentElement.clientHeight,
      }));
      expect(s.sw).toBeLessThanOrEqual(vp.width);
      expect(s.sh).toBeLessThanOrEqual(vp.height);
      expect(s.bw).toBeLessThanOrEqual(vp.width);
      expect(s.bh).toBeLessThanOrEqual(vp.height);
    });

    test('scene, title, dialogue and button do not overlap', async ({ page }) => {
      const named = {
        scene: await rect(page, SCENE),
        title: await rect(page, TITLE),
        dialogue: await rect(page, DIALOGUE),
        button: await rect(page, BUTTON),
      };
      const names = Object.keys(named) as Array<keyof typeof named>;
      for (let i = 0; i < names.length; i++) {
        for (let j = i + 1; j < names.length; j++) {
          expect(
            intersects(named[names[i]], named[names[j]]),
            `${names[i]} overlaps ${names[j]}`,
          ).toBe(false);
        }
      }
    });
  });
}
