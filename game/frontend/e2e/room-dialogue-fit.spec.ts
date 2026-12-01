import { test, expect } from '@playwright/test';
import { VIEWPORTS } from './viewports';

// The boy's greeting, fully typed, must be reachable inside the dialogue panel, the panel must
// not touch the START JOURNEY button, and the page must not scroll, at all eight viewports.

const BOY_LINES = 'HELLO, TRAVELER! I FOUND A TINY SEED. WILL YOU HELP ME GROW A WORLD?';
const PANEL = '[data-room-screen] [data-region="dialogue"]';
const TEXT = '[data-room-screen] [data-region="dialogue"] [data-dialogue-text]';

test('the dialogue fit spec covers the 8 required viewports', () => {
  const sizes = VIEWPORTS.map((v) => `${v.width}x${v.height}`).sort();
  expect(sizes).toEqual(
    ['320x568', '375x667', '390x844', '430x932', '768x1024', '844x390', '1366x768', '1920x1080'].sort(),
  );
});

for (const vp of VIEWPORTS) {
  const size = `${vp.width}x${vp.height}`;
  test.describe(`dialogue fit at ${size}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('last line reachable, no overlap with START JOURNEY, no page scroll, clean console', async ({ page }) => {
      const problems: string[] = [];
      page.on('console', (m) => {
        if (m.type() === 'error' || m.type() === 'warning') problems.push(`console ${m.type()}: ${m.text()}`);
      });
      page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
      page.on('requestfailed', (r) => problems.push(`requestfailed: ${r.url()}`));
      page.on('response', (r) => {
        if (r.status() >= 400) problems.push(`http ${r.status()}: ${r.url()}`);
      });

      await page.goto('/');
      await page.getByRole('button', { name: /start adventure/i }).click();
      await expect(page.locator('[data-room-screen]')).toBeVisible();
      await expect(page.locator(TEXT)).toHaveText(BOY_LINES, { timeout: 10000 });
      await page.evaluate(() => document.fonts.ready);

      const geo = await page.evaluate(
        ({ panelSel, textSel }) => {
          const panel = document.querySelector<HTMLElement>(panelSel)!;
          const text = document.querySelector<HTMLElement>(textSel)!;
          const btn = Array.from(document.querySelectorAll<HTMLElement>('.start-button')).find((b) => {
            const r = b.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
          })!;

          const lastLineRect = () => {
            const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
            let last: Text | null = null;
            while (walker.nextNode()) {
              const t = walker.currentNode as Text;
              if ((t.textContent ?? '').trim()) last = t;
            }
            const range = document.createRange();
            range.selectNodeContents(last!);
            const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0 && r.height > 0);
            const r = rects[rects.length - 1];
            return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height };
          };
          const inside = (l: { top: number; bottom: number; left: number; right: number }) => {
            const p = panel.getBoundingClientRect();
            const t = text.getBoundingClientRect();
            const e = 1;
            return (
              l.top >= p.top - e && l.bottom <= p.bottom + e && l.left >= p.left - e && l.right <= p.right + e &&
              l.top >= t.top - e && l.bottom <= t.bottom + e
            );
          };

          const before = lastLineRect();
          const insideBefore = inside(before);

          // intentional scrolling: scroll every scrollable ancestor (text up to panel) to the bottom
          let scrollable = false;
          for (let el: HTMLElement | null = text; el; el = el === panel ? null : el.parentElement) {
            if (el.scrollHeight > el.clientHeight + 1) {
              const oy = getComputedStyle(el).overflowY;
              if (oy === 'auto' || oy === 'scroll') scrollable = true;
              el.scrollTop = el.scrollHeight;
            }
          }
          const after = lastLineRect();
          const insideAfter = inside(after);

          const p = panel.getBoundingClientRect();
          const b = btn.getBoundingClientRect();
          const w = Math.min(p.right, b.right) - Math.max(p.left, b.left);
          const h = Math.min(p.bottom, b.bottom) - Math.max(p.top, b.top);

          const doc = document.documentElement;
          return {
            insideBefore,
            insideAfter,
            scrollable,
            lineHeight: after.height,
            fontSize: parseFloat(getComputedStyle(text).fontSize),
            overlapW: w,
            overlapH: h,
            panelHeight: p.height,
            scrollWidth: doc.scrollWidth,
            scrollHeight: doc.scrollHeight,
            bodyScrollWidth: document.body.scrollWidth,
            bodyScrollHeight: document.body.scrollHeight,
            vw: window.innerWidth,
            vh: window.innerHeight,
          };
        },
        { panelSel: PANEL, textSel: TEXT },
      );

      expect(geo.panelHeight, 'dialogue panel is visible').toBeGreaterThan(0);
      expect(geo.fontSize, 'dialogue text >= 16px').toBeGreaterThanOrEqual(16);
      expect(
        geo.insideBefore || (geo.scrollable && geo.insideAfter),
        `last line inside the panel (or the panel scrolls to it): ${JSON.stringify(geo)}`,
      ).toBe(true);
      expect(geo.insideAfter, 'last line inside the panel once scrolled to the end').toBe(true);

      expect(geo.overlapW > 0.5 && geo.overlapH > 0.5, 'dialogue panel does not intersect START JOURNEY').toBe(false);

      expect(geo.scrollHeight, 'no vertical page scroll').toBeLessThanOrEqual(geo.vh);
      expect(geo.scrollWidth, 'no horizontal page scroll').toBeLessThanOrEqual(geo.vw);
      expect(geo.bodyScrollHeight, 'no vertical body scroll').toBeLessThanOrEqual(geo.vh);
      expect(geo.bodyScrollWidth, 'no horizontal body scroll').toBeLessThanOrEqual(geo.vw);

      expect(problems, 'console is clean').toEqual([]);
    });
  });
}
