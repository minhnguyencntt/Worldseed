import { test, expect, type Page } from '@playwright/test';
import { waitForLayoutSettled } from './settle';

// After a room object is opened, Inspect, Search and Loot must be reachable,
// at least 44x44, not overlapping, with no horizontal overflow.
const ROOM = '[data-room-screen]';
const START = '[data-start-screen]';
const BAR = `${ROOM} [data-action-bar]`;

const VIEWPORTS = [
  { width: 320, height: 568 },
  { width: 375, height: 667 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 768, height: 1024 },
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
];

async function openObject(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator(START)).toBeVisible();
  await waitForLayoutSettled(page);
  await page.getByRole('button', { name: /start adventure/i }).click();
  await expect(page.locator(ROOM)).toBeVisible();
  const canvas = page.locator(`${ROOM} [data-region="viewport"] canvas`);
  await expect(canvas).toBeVisible();
  await waitForLayoutSettled(page);
  const box = await canvas.boundingBox();
  if (!box) throw new Error('room canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  // Bookshelf at room point (60,40).
  await page.mouse.click(box.x + box.width / 2 + (60 - 160) * zoom, box.y + box.height / 2 + (40 - 90) * zoom);
  await expect(page.locator(`${BAR} [data-action="search"]`)).toBeVisible({ timeout: 15000 });
  await waitForLayoutSettled(page);
}

for (const vp of VIEWPORTS) {
  test.describe(`room action buttons at ${vp.width}x${vp.height}`, () => {
    test.use({ viewport: vp });

    test('Inspect, Search and Loot fit, are 44x44, do not overlap, no horizontal overflow', async ({ page }) => {
      test.setTimeout(60000);
      await openObject(page);

      const actions = ['inspect', 'search', 'loot'];
      for (const a of actions) {
        const btn = page.locator(`${BAR} [data-action="${a}"]`);
        await expect(btn).toBeVisible();
        // Reachable: inside the viewport, or inside a scroll region that brings it into view.
        await btn.scrollIntoViewIfNeeded();
      }
      await waitForLayoutSettled(page);

      const result = await page.evaluate((names) => {
        const vw = document.documentElement.clientWidth;
        const vh = window.innerHeight;
        const boxes = names.map((a) => {
          const el = document.querySelector(`[data-room-screen] [data-action-bar] [data-action="${a}"]`) as HTMLElement;
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          return {
            a, x: r.x, y: r.y, w: r.width, h: r.height,
            reachable: hit === el || el.contains(hit),
          };
        });
        return {
          boxes, vw, vh,
          scrollWidth: document.documentElement.scrollWidth,
          bodyScrollWidth: document.body.scrollWidth,
        };
      }, actions);

      for (const b of result.boxes) {
        expect(b.w, `${b.a} width`).toBeGreaterThanOrEqual(44);
        expect(b.h, `${b.a} height`).toBeGreaterThanOrEqual(44);
        expect(b.x, `${b.a} left`).toBeGreaterThanOrEqual(-0.5);
        expect(b.y, `${b.a} top`).toBeGreaterThanOrEqual(-0.5);
        expect(b.x + b.w, `${b.a} right`).toBeLessThanOrEqual(result.vw + 0.5);
        expect(b.y + b.h, `${b.a} bottom`).toBeLessThanOrEqual(result.vh + 0.5);
        expect(b.reachable, `${b.a} is topmost at its centre`).toBe(true);
      }
      for (let i = 0; i < result.boxes.length; i++) {
        for (let j = i + 1; j < result.boxes.length; j++) {
          const p = result.boxes[i];
          const q = result.boxes[j];
          const overlap = p.x < q.x + q.w - 0.5 && q.x < p.x + p.w - 0.5 && p.y < q.y + q.h - 0.5 && q.y < p.y + p.h - 0.5;
          expect(overlap, `${p.a} overlaps ${q.a}`).toBe(false);
        }
      }
      expect(result.scrollWidth).toBeLessThanOrEqual(result.vw);
      expect(result.bodyScrollWidth).toBeLessThanOrEqual(result.vw);
    });
  });
}
