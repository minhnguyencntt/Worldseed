import { test, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VIEWPORTS } from './viewports';

// Garden dialogue: all of the boy's text is visible, or the text region scrolls so every line is reachable.
// Checked with DOM geometry (scrollHeight vs clientHeight, last line scrolled into view) at every viewport.
const GARDEN = '[data-garden-screen]';
const GARDEN_CANVAS = `${GARDEN} [data-region="viewport"] canvas`;
const PANEL = `${GARDEN} [data-region="dialogue"] [data-dialogue]`;
const TEXT = `${GARDEN} [data-region="dialogue"] [data-dialogue-text]`;
const PORTRAIT = `${GARDEN} [data-region="dialogue"] [data-dialogue-portrait]`;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SHOTS_DIR = path.join(__dirname, '..', '.devion-shots');
mkdirSync(SHOTS_DIR, { recursive: true });

const LONG =
  'THE GARDEN IS FULL OF THINGS TO SEE. THE HENS SCRATCH AT THE DIRT, THE WASHING FLAPS ON THE LINE, AND THE OAK DROPS LEAVES ON THE POND. '.repeat(6) +
  'LAST LINE REACHABLE.';
const UNBROKEN = 'A'.repeat(300);

const CASES = [
  { name: 'default', text: null as string | null },
  { name: 'short', text: 'HI!' },
  { name: 'long', text: LONG },
  { name: 'unbroken', text: UNBROKEN },
];

async function enterGarden(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole('button', { name: /start adventure/i }).click();
  await expect(page.locator('[data-room-viewport][data-canvas-ready="true"]')).toBeVisible({ timeout: 15000 });
  const canvas = page.locator('[data-room-screen] [data-region="viewport"] canvas');
  const box = await canvas.boundingBox();
  if (!box) throw new Error('room canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2 + 80 * zoom);
  await expect(page.locator('[data-door-choice]')).toBeVisible({ timeout: 30000 });
  await page.getByRole('button', { name: /go outside/i }).click();
  await expect(page.locator(GARDEN_CANVAS)).toBeVisible({ timeout: 15000 });
  await expect(page.locator(TEXT)).toBeVisible();
}

for (const vp of VIEWPORTS) {
  for (const c of CASES) {
    test(`garden dialogue (${c.name}) is never clipped at ${vp.width}x${vp.height}`, async ({ page }) => {
      test.setTimeout(90000);
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await enterGarden(page);
      if (c.text !== null) {
        await page.evaluate(([sel, t]) => {
          (document.querySelector(sel) as HTMLElement).textContent = t;
        }, [TEXT, c.text]);
      }

      const m = await page.evaluate(
        ([textSel, panelSel, portraitSel]) => {
          const t = document.querySelector(textSel) as HTMLElement;
          const p = document.querySelector(panelSel) as HTMLElement;
          const img = document.querySelector(portraitSel) as HTMLElement;
          const cs = getComputedStyle(t);
          const scrollable = /auto|scroll/.test(cs.overflowY);
          // scroll the text region (and any scrolling ancestors) so the last line is on screen
          t.scrollTop = t.scrollHeight;
          const range = document.createRange();
          range.selectNodeContents(t);
          const rects = Array.from(range.getClientRects());
          const last = rects[rects.length - 1];
          const tr = t.getBoundingClientRect();
          const pr = p.getBoundingClientRect();
          const ir = img.getBoundingClientRect();
          const de = document.documentElement;
          return {
            sh: t.scrollHeight, ch: t.clientHeight, sw: t.scrollWidth, cw: t.clientWidth,
            scrollable, fontSize: parseFloat(cs.fontSize), textOverflow: cs.textOverflow,
            lastBottom: last ? last.bottom : 0, lastTop: last ? last.top : 0,
            tr: { top: tr.top, bottom: tr.bottom }, pr: { left: pr.left, right: pr.right, top: pr.top, bottom: pr.bottom },
            ir: { right: ir.right, left: ir.left, width: ir.width, height: ir.height },
            docSw: de.scrollWidth, docCw: de.clientWidth, vh: window.innerHeight,
          };
        },
        [TEXT, PANEL, PORTRAIT],
      );

      // every line reachable: either everything fits, or the region scrolls on purpose
      expect(m.sh <= m.ch + 1 || m.scrollable, `text clipped: scrollHeight=${m.sh} clientHeight=${m.ch}, overflow not scrollable`).toBe(true);
      // the last line, after scrolling to the bottom, lies inside the text region
      expect(m.lastBottom, 'last line bottom inside text region').toBeLessThanOrEqual(m.tr.bottom + 1);
      expect(m.lastTop, 'last line top inside text region').toBeGreaterThanOrEqual(m.tr.top - 1);
      // no horizontal clipping or page overflow, no truncation, text 16px or larger
      expect(m.sw, 'text scrollWidth').toBeLessThanOrEqual(m.cw + 1);
      expect(m.docSw, 'document horizontal overflow').toBeLessThanOrEqual(m.docCw);
      expect(m.textOverflow).not.toBe('ellipsis');
      expect(m.fontSize).toBeGreaterThanOrEqual(16);
      // the text stays beside the portrait inside the panel; the panel is inside the viewport horizontally
      expect(m.ir.right).toBeLessThanOrEqual(m.pr.right + 1);
      expect(m.pr.left).toBeGreaterThanOrEqual(-1);
      expect(m.pr.right).toBeLessThanOrEqual(vp.width + 1);
      expect(m.ir.width).toBeGreaterThan(0);

      await page.screenshot({ path: path.join(SHOTS_DIR, `garden-dialogue-${c.name}-${vp.width}x${vp.height}.png`) });
    });
  }
}
