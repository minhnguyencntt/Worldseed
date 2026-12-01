import { test, expect, type Page } from '@playwright/test';
import { VIEWPORTS } from './viewports';
import { findOverlaps } from './geometry';

// Contract for the Frame component (src/ui/Frame.ts):
//   createFrame(content: HTMLElement): HTMLElement
//   returns the root `.frame`, containing
//     [data-frame-content]  the content wrapper that holds `content`
//     [data-frame-corner]   four corner decorations (outside the content box)
// The spec mounts the frame in a parent of constrained width and checks geometry.

const SHORT = 'Hi';
const NORMAL =
  'The old road bends past the mill and into the hills, where the lantern light of the village fades behind you.';
const LONG_UNBROKEN = 'W'.repeat(600);

const CONTENTS = [
  { name: 'short', text: SHORT },
  { name: 'normal', text: NORMAL },
  { name: 'long-unbroken', text: LONG_UNBROKEN },
] as const;

const cases = VIEWPORTS.flatMap((v) => [
  { ...v, orientation: 'portrait' as const, w: Math.min(v.width, v.height), h: Math.max(v.width, v.height) },
  { ...v, orientation: 'landscape' as const, w: Math.max(v.width, v.height), h: Math.min(v.width, v.height) },
]);

async function mountFrame(page: Page, text: string) {
  await page.goto('/');
  await page.evaluate(async (t) => {
    // Vite dev server serves source modules directly.
    await import(/* @vite-ignore */ '/src/ui/tokens.css');
    await import(/* @vite-ignore */ '/src/ui/frame.css');
    const mod = await import(/* @vite-ignore */ '/src/ui/Frame.ts');
    document.body.innerHTML = '';
    const parent = document.createElement('div');
    parent.id = 'frame-parent';
    parent.style.cssText = 'width:calc(100% - 32px);margin:0 16px;box-sizing:border-box;';
    const content = document.createElement('p');
    content.textContent = t;
    content.style.margin = '0';
    parent.appendChild(mod.createFrame(content));
    document.body.appendChild(parent);
  }, text);
  await expect(page.locator('.frame')).toBeVisible();
}

for (const c of cases) {
  test.describe(`${c.name} ${c.w}x${c.h} ${c.orientation}`, () => {
    test.use({ viewport: { width: c.w, height: c.h } });

    for (const content of CONTENTS) {
      test(`frame with ${content.name} content`, async ({ page }, info) => {
        await mountFrame(page, content.text);

        const m = await page.evaluate(() => {
          const rect = (el: Element) => {
            const r = el.getBoundingClientRect();
            return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
          };
          const parent = document.getElementById('frame-parent')!;
          const frame = document.querySelector('.frame') as HTMLElement;
          const body = frame.querySelector('[data-frame-content]') as HTMLElement;
          const cs = getComputedStyle(body);
          return {
            parent: rect(parent),
            frame: rect(frame),
            body: rect(body),
            corners: Array.from(frame.querySelectorAll('[data-frame-corner]')).map(rect),
            frameScrollW: frame.scrollWidth,
            frameClientW: frame.clientWidth,
            bodyScrollW: body.scrollWidth,
            bodyClientW: body.clientWidth,
            overflowX: cs.overflowX,
            docScrollW: document.documentElement.scrollWidth,
            docClientW: document.documentElement.clientWidth,
            text: body.textContent ?? '',
          };
        });

        // frame stays inside its parent
        expect(m.frame.left).toBeGreaterThanOrEqual(m.parent.left - 0.5);
        expect(m.frame.right).toBeLessThanOrEqual(m.parent.right + 0.5);
        expect(m.frame.top).toBeGreaterThanOrEqual(m.parent.top - 0.5);
        expect(m.frame.bottom).toBeLessThanOrEqual(m.parent.bottom + 0.5);

        // no horizontal overflow
        expect(m.frameScrollW).toBeLessThanOrEqual(m.frameClientW);
        expect(m.docScrollW).toBeLessThanOrEqual(m.docClientW);
        expect(m.frame.right).toBeLessThanOrEqual(c.w + 0.5);

        // long content wraps or scrolls inside the content box
        const wraps = m.bodyScrollW <= m.bodyClientW + 1;
        const scrolls = m.overflowX === 'auto' || m.overflowX === 'scroll';
        expect(wraps || scrolls, 'content wraps or scrolls inside').toBe(true);
        expect(m.text).toContain(content.text); // never truncated or replaced

        // four corners, inside the frame, never intersecting the content box
        expect(m.corners).toHaveLength(4);
        for (const k of m.corners) {
          expect(k.width).toBeGreaterThan(0);
          expect(k.left).toBeGreaterThanOrEqual(m.frame.left - 0.5);
          expect(k.right).toBeLessThanOrEqual(m.frame.right + 0.5);
          expect(k.top).toBeGreaterThanOrEqual(m.frame.top - 0.5);
          expect(k.bottom).toBeLessThanOrEqual(m.frame.bottom + 0.5);
          const w = Math.min(k.right, m.body.right) - Math.max(k.left, m.body.left);
          const h = Math.min(k.bottom, m.body.bottom) - Math.max(k.top, m.body.top);
          expect(w > 0.5 && h > 0.5, 'corner must not cover content').toBe(false);
        }

        // same check through the shared helper (first corner vs content)
        expect(
          await findOverlaps(page, ['[data-frame-content]', '[data-frame-corner]'], { ignoreParentChild: true }),
        ).toEqual([]);

        await page.screenshot({ path: info.outputPath(`frame-${content.name}-${c.name}-${c.orientation}.png`) });
      });
    }
  });
}
