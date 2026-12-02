import { test, expect, type Page } from '@playwright/test';
import { waitForLayoutSettled } from './settle';

// After SEND succeeds on a tapped object, 'Your idea for the <object> was saved.' must be fully
// visible, not covered by the action bar, and the four action buttons must not overlap or overflow.
const ROOM = '[data-room-screen]';
const START = '[data-start-screen]';
const BAR = `${ROOM} [data-action-bar]`;
const DIALOG = '[data-suggestion-panel]';
const TEXT = `${ROOM} [data-region="dialogue"] [data-dialogue-text]`;
const BOOKSHELF = { x: 60, y: 40 };

const VIEWPORTS = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 1366, height: 768 },
];

async function sendIdea(page: Page, idea: string): Promise<void> {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator(START)).toBeVisible();
  await page.getByRole('button', { name: /start adventure/i }).click();
  const canvas = page.locator(`${ROOM} [data-region="viewport"] canvas`);
  await expect(canvas).toBeVisible();
  await waitForLayoutSettled(page);
  const box = await canvas.boundingBox();
  if (!box) throw new Error('room canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  await page.mouse.click(
    box.x + box.width / 2 + (BOOKSHELF.x - 160) * zoom,
    box.y + box.height / 2 + (BOOKSHELF.y - 90) * zoom,
  );
  const whatNext = page.locator(`${BAR} [data-action="what-next"]`);
  await expect(whatNext).toBeVisible({ timeout: 30000 });
  await whatNext.click();
  await expect(page.locator(DIALOG)).toBeVisible({ timeout: 10000 });
  await page.locator(`${DIALOG} textarea`).fill(idea);
  await page.getByRole('button', { name: 'SEND' }).click();
  await expect(page.locator(DIALOG)).toHaveCount(0, { timeout: 10000 });
  await expect(page.locator(TEXT)).toHaveText(/your idea for the bookshelf was saved\./i);
  await waitForLayoutSettled(page);
}

for (const vp of VIEWPORTS) {
  test.describe(`saved message at ${vp.width}x${vp.height}`, () => {
    test.use({ viewport: vp });

    test('the saved message is fully visible and not covered by the action bar', async ({ page }) => {
      test.setTimeout(120000);
      await sendIdea(page, `Saved layout check ${vp.width}x${vp.height} ${Date.now()}`);
      await expect(page.locator(BAR)).toBeVisible();

      const result = await page.evaluate(
        ({ textSel, barSel }) => {
          const text = document.querySelector(textSel) as HTMLElement;
          const bar = document.querySelector(barSel) as HTMLElement;
          const t = text.getBoundingClientRect();
          const b = bar.getBoundingClientRect();
          // Clip ancestors: the text rect must lie inside every ancestor that clips or scrolls.
          let clippedBy: string | null = null;
          for (let el = text.parentElement; el && el !== document.body; el = el.parentElement) {
            const cs = getComputedStyle(el);
            if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
            const r = el.getBoundingClientRect();
            if (t.top < r.top - 1 || t.bottom > r.bottom + 1 || t.left < r.left - 1 || t.right > r.right + 1) {
              clippedBy = el.tagName + '.' + el.className;
            }
          }
          // Hit test a grid of points over the text: each must land on the text or its descendants/ancestors, never the bar.
          let covered = 0;
          for (let i = 1; i <= 4; i++) {
            for (let j = 1; j <= 4; j++) {
              const x = t.left + (t.width * i) / 5;
              const y = t.top + (t.height * j) / 5;
              const hit = document.elementFromPoint(x, y);
              if (hit && bar.contains(hit)) covered++;
            }
          }
          return {
            text: { top: t.top, bottom: t.bottom, left: t.left, right: t.right, h: t.height },
            bar: { top: b.top, bottom: b.bottom },
            vw: window.innerWidth,
            vh: window.innerHeight,
            selfClipped: text.scrollHeight - text.clientHeight,
            clippedBy,
            covered,
          };
        },
        { textSel: TEXT, barSel: BAR },
      );

      expect(result.text.h).toBeGreaterThan(0);
      expect(result.text.left).toBeGreaterThanOrEqual(0);
      expect(result.text.right).toBeLessThanOrEqual(result.vw);
      expect(result.text.top).toBeGreaterThanOrEqual(0);
      expect(result.text.bottom).toBeLessThanOrEqual(result.vh);
      expect(result.text.bottom, 'text ends above the action bar').toBeLessThanOrEqual(result.bar.top + 0.5);
      expect(result.selfClipped, 'text is not clipped by its own box').toBeLessThanOrEqual(1);
      expect(result.clippedBy, 'no clipping ancestor').toBeNull();
      expect(result.covered, 'points of the message covered by the action bar').toBe(0);
    });

    test('the four action buttons are readable, at least 44px tall, not overlapping, not overflowing', async ({ page }) => {
      test.setTimeout(120000);
      await sendIdea(page, `Saved buttons check ${vp.width}x${vp.height} ${Date.now()}`);

      const buttons = page.locator(`${BAR} [data-action]`);
      await expect(buttons).toHaveCount(4);
      const boxes = await buttons.evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          const h = el as HTMLElement;
          return {
            label: (el.textContent ?? '').trim(),
            left: r.left,
            right: r.right,
            top: r.top,
            bottom: r.bottom,
            w: r.width,
            h: r.height,
            textOverflow: h.scrollWidth - h.clientWidth,
            fontSize: parseFloat(getComputedStyle(h).fontSize),
          };
        }),
      );
      for (const b of boxes) {
        expect(b.label.length, 'button has a label').toBeGreaterThan(0);
        expect(b.h, `${b.label} height`).toBeGreaterThanOrEqual(44);
        expect(b.w, `${b.label} width`).toBeGreaterThanOrEqual(44);
        expect(b.left, `${b.label} left`).toBeGreaterThanOrEqual(0);
        expect(b.right, `${b.label} right`).toBeLessThanOrEqual(vp.width);
        expect(b.top, `${b.label} top`).toBeGreaterThanOrEqual(0);
        expect(b.bottom, `${b.label} bottom`).toBeLessThanOrEqual(vp.height);
        expect(b.textOverflow, `${b.label} label overflows its button`).toBeLessThanOrEqual(1);
        expect(b.fontSize, `${b.label} font size`).toBeGreaterThanOrEqual(12);
      }
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i];
          const c = boxes[j];
          const overlap = a.left < c.right - 0.5 && c.left < a.right - 0.5 && a.top < c.bottom - 0.5 && c.top < a.bottom - 0.5;
          expect(overlap, `${a.label} overlaps ${c.label}`).toBe(false);
        }
      }

      const barOverflow = await page.locator(BAR).evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(barOverflow).toBeLessThanOrEqual(0);
      const pageOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(pageOverflow).toBeLessThanOrEqual(0);
    });
  });
}
