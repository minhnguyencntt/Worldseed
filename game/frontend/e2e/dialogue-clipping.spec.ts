import { test, expect, type Page } from '@playwright/test';
import { waitForLayoutSettled } from './settle';

// The longest dialogue text (the table's inspect line) must be fully reachable once the typewriter
// finishes: the text area grows or scrolls on purpose, the last line sits inside the viewport,
// and the dialogue panel never intersects the action bar. Checked with DOM geometry.
const ROOM = '[data-room-screen]';
const TEXT = `${ROOM} [data-region="dialogue"] [data-dialogue-text]`;
const PANEL = `${ROOM} [data-region="dialogue"]`;
const BAR = `${ROOM} [data-action-bar]`;
const LONGEST =
  'A sturdy table. A retro handheld Game Shell glows soft green, sprouts growing from its top.';

const SIZES = [
  { width: 320, height: 568 },
  { width: 375, height: 667 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1366, height: 768 },
];

async function tapRoom(page: Page, rx: number, ry: number): Promise<void> {
  await waitForLayoutSettled(page);
  const canvas = page.locator(`${ROOM} [data-region="viewport"] canvas`);
  const box = await canvas.boundingBox();
  if (!box) throw new Error('room canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  await page.mouse.click(box.x + box.width / 2 + (rx - 160) * zoom, box.y + box.height / 2 + (ry - 90) * zoom);
}

for (const vp of SIZES) {
  test.describe(`dialogue clipping at ${vp.width}x${vp.height}`, () => {
    test.use({ viewport: vp });

    // Clear saved state before every run (also with --repeat-each) so the game starts fresh
    // and the Inspect button is found. The init script runs before the app loads on each navigation.
    test.beforeEach(async ({ page }) => {
      await page.addInitScript(() => {
        try {
          localStorage.clear();
          sessionStorage.clear();
        } catch {
          /* storage unavailable */
        }
      });
    });

    test('last line is not clipped and does not overlap the action bar', async ({ page }) => {
      test.setTimeout(90000);
      await page.goto('/');
      expect(await page.evaluate(() => localStorage.length), 'localStorage is cleared at start').toBe(0);
      await waitForLayoutSettled(page);
      await page.getByRole('button', { name: /start adventure/i }).click();
      await expect(page.locator(`${ROOM} [data-region="viewport"] canvas`)).toBeVisible();

      const inspectBtn = page.locator(`${BAR} [data-action="inspect"]`);
      // Under load the room can ignore a tap made before its scene is ready: tap again until it registers.
      await expect(async () => {
        await tapRoom(page, 240, 110);
        await expect(inspectBtn).toBeVisible({ timeout: 2000 });
      }).toPass({ timeout: 30000 });
      await waitForLayoutSettled(page);
      await inspectBtn.click();
      // typewriter finished: the whole text is present
      await expect(page.locator(TEXT)).toHaveText(LONGEST, { timeout: 10000 });
      await page.evaluate(() => document.fonts.ready);

      await waitForLayoutSettled(page);
      const geo = await page.evaluate(
        ({ textSel, panelSel, barSel }) => {
          const text = document.querySelector<HTMLElement>(textSel)!;
          const panel = document.querySelector<HTMLElement>(panelSel)!;
          const bar = document.querySelector<HTMLElement>(barSel)!;
          const lastLine = () => {
            const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
            let last: Text | null = null;
            while (walker.nextNode()) if ((walker.currentNode.textContent ?? '').trim()) last = walker.currentNode as Text;
            const range = document.createRange();
            range.selectNodeContents(last!);
            const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0 && r.height > 0);
            const r = rects[rects.length - 1];
            return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
          };
          const overflowY = getComputedStyle(text).overflowY;
          const scrollable = overflowY === 'auto' || overflowY === 'scroll';
          const fits = text.scrollHeight <= text.clientHeight + 1;
          // measure BEFORE any scrolling: the app itself must have scrolled to the bottom
          const atBottomGap = text.scrollHeight - (text.scrollTop + text.clientHeight);
          const line = lastLine();
          const t = text.getBoundingClientRect();
          const p = panel.getBoundingClientRect();
          const b = bar.getBoundingClientRect();
          const overlapW = Math.min(p.right, b.right) - Math.max(p.left, b.left);
          const overlapH = Math.min(p.bottom, b.bottom) - Math.max(p.top, b.top);
          const buttons = Array.from(bar.querySelectorAll<HTMLElement>('button')).map((el) => {
            const r = el.getBoundingClientRect();
            return { w: r.width, h: r.height };
          });
          const doc = document.documentElement;
          const interactive = Array.from(
            document.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [role="button"]'),
          ).filter((el) => !panel.contains(el) && el.getBoundingClientRect().width > 0);
          const hitControls = interactive.filter((el) => {
            const r = el.getBoundingClientRect();
            return p.left < r.right && p.right > r.left && p.top < r.bottom && p.bottom > r.top;
          }).length;
          return {
            atBottomGap,
            hitControls,
            fits,
            scrollable,
            line,
            t: { top: t.top, bottom: t.bottom },
            barVisible: b.width > 0 && b.height > 0,
            overlapW,
            overlapH,
            lineHitsBar:
              line.left < b.right && line.right > b.left && line.top < b.bottom && line.bottom > b.top,
            fontSize: parseFloat(getComputedStyle(text).fontSize),
            buttons,
            hOverflow: doc.scrollWidth - window.innerWidth,
            vw: window.innerWidth,
            vh: window.innerHeight,
          };
        },
        { textSel: TEXT, panelSel: PANEL, barSel: BAR },
      );

      const info = JSON.stringify(geo);
      expect(Math.abs(geo.atBottomGap), `text area is scrolled to its bottom without help: ${info}`).toBeLessThanOrEqual(1);
      expect(geo.hitControls, `dialogue overlaps another control: ${info}`).toBe(0);
      expect(geo.barVisible, 'action bar is visible').toBe(true);
      expect(geo.fits || geo.scrollable, `text area grows or scrolls on purpose: ${info}`).toBe(true);
      expect(geo.fontSize).toBeGreaterThanOrEqual(16);
      // last line inside the viewport and inside the text area (once scrolled to the end)
      expect(geo.line.top, info).toBeGreaterThanOrEqual(0);
      expect(geo.line.left, info).toBeGreaterThanOrEqual(0);
      expect(geo.line.right, info).toBeLessThanOrEqual(geo.vw);
      expect(geo.line.bottom, info).toBeLessThanOrEqual(geo.vh);
      expect(geo.line.top, info).toBeGreaterThanOrEqual(geo.t.top - 1);
      expect(geo.line.bottom, info).toBeLessThanOrEqual(geo.t.bottom + 1);
      // no intersection of the dialogue panel (and so its last line) with the action bar
      expect(geo.overlapW > 0 && geo.overlapH > 0, `panel overlaps action bar: ${info}`).toBe(false);
      expect(geo.lineHitsBar, `last line overlaps action bar: ${info}`).toBe(false);
      for (const b of geo.buttons) {
        expect(b.w, info).toBeGreaterThanOrEqual(44);
        expect(b.h, info).toBeGreaterThanOrEqual(44);
      }
      expect(geo.hOverflow, 'no horizontal overflow').toBeLessThanOrEqual(0);
    });
  });
}

// Start screen: every dialogue line is visible or reachable by scrolling, at the four spec viewports.
const START_SIZES = [
  { width: 320, height: 568 },
  { width: 375, height: 667 },
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
];

for (const vp of START_SIZES) {
  test.describe(`start dialogue at ${vp.width}x${vp.height}`, () => {
    test.use({ viewport: vp });

    test('every line is visible or reachable, text is 16px+, nothing overflows horizontally', async ({ page }) => {
      await page.addInitScript(() => {
        try {
          localStorage.clear();
        } catch {
          /* storage unavailable */
        }
      });
      await page.goto('/');
      const dialogue = page.locator('[data-region="dialogue"]');
      await expect(dialogue).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const lines = dialogue.locator('p');
      await expect(lines.first()).toBeVisible();

      await waitForLayoutSettled(page);
      const geo = await dialogue.evaluate((el) => {
        const cs = getComputedStyle(el);
        const doc = document.documentElement;
        return {
          sh: el.scrollHeight,
          ch: el.clientHeight,
          sw: el.scrollWidth,
          cw: el.clientWidth,
          oy: cs.overflowY,
          docScroll: doc.scrollWidth,
          vw: window.innerWidth,
        };
      });
      const info = JSON.stringify(geo);
      expect(geo.docScroll, `no horizontal overflow: ${info}`).toBeLessThanOrEqual(geo.vw);
      expect(geo.sw, info).toBeLessThanOrEqual(geo.cw + 1);
      if (geo.sh > geo.ch + 1) expect(['auto', 'scroll'], `clipped text must scroll: ${info}`).toContain(geo.oy);

      const n = await lines.count();
      expect(n).toBeGreaterThan(0);
      for (let i = 0; i < n; i++) {
        const line = lines.nth(i);
        // wait for the typewriter to finish this line's text
        await expect(line).not.toHaveText('', { timeout: 15000 });
        await line.scrollIntoViewIfNeeded();
        await waitForLayoutSettled(page);
        const b = (await line.boundingBox())!;
        const d = (await dialogue.boundingBox())!;
        expect(b.y, `line ${i} top inside dialogue`).toBeGreaterThanOrEqual(d.y - 1);
        expect(b.y + b.height, `line ${i} bottom inside dialogue`).toBeLessThanOrEqual(d.y + d.height + 1);
        expect(b.x + b.width, `line ${i} inside viewport width`).toBeLessThanOrEqual(vp.width + 1);
        const fs = await line.evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
        expect(fs).toBeGreaterThanOrEqual(16);
        const ellipsis = await line.evaluate((e) => getComputedStyle(e).textOverflow);
        expect(ellipsis).not.toBe('ellipsis');
      }
    });
  });
}
