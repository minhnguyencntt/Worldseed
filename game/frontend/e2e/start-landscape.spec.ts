import { test, expect, type Page } from '@playwright/test';
import { VIEWPORTS } from './viewports';
import { findHorizontalOverflow, findOverlaps } from './geometry';

// The starting screen at each required viewport (both orientations, plus extra landscape phones):
// title, hero scene, the boy's greeting and START ADVENTURE are visible inside the viewport,
// do not overlap, the page has no horizontal overflow and the button is at least 44x44.
const SCENE = '[data-region="scene"]';
const TITLE = '[data-region="title"]';
const DIALOGUE = '[data-region="dialogue"]';
const BUTTON = '[data-region="button"] button';

const extra = [
  { name: 'phone-landscape-667', width: 667, height: 375 },
  { name: 'phone-landscape-932', width: 932, height: 430 },
  { name: 'tablet-landscape', width: 1024, height: 768 },
];

const cases = [
  ...VIEWPORTS.flatMap((v) => [
    { name: `${v.name} portrait`, w: Math.min(v.width, v.height), h: Math.max(v.width, v.height) },
    { name: `${v.name} landscape`, w: Math.max(v.width, v.height), h: Math.min(v.width, v.height) },
  ]),
  ...extra.map((v) => ({ name: v.name, w: v.width, h: v.height })),
];

async function rect(page: Page, sel: string) {
  return page.locator(sel).first().evaluate((el) => {
    const b = el.getBoundingClientRect();
    return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height };
  });
}

for (const c of cases) {
  test(`start screen layout ${c.name} ${c.w}x${c.h}`, async ({ page }) => {
    await page.setViewportSize({ width: c.w, height: c.h });
    await page.goto('/');
    await expect(page.locator(BUTTON)).toBeVisible();

    for (const sel of [TITLE, SCENE, DIALOGUE, BUTTON]) {
      await expect(page.locator(sel).first(), `${sel} visible`).toBeVisible();
      const r = await rect(page, sel);
      expect(r.width, `${sel} width`).toBeGreaterThan(0);
      expect(r.height, `${sel} height`).toBeGreaterThan(0);
      expect(r.left, `${sel} left in viewport`).toBeGreaterThanOrEqual(-0.5);
      expect(r.top, `${sel} top in viewport`).toBeGreaterThanOrEqual(-0.5);
      expect(r.right, `${sel} right in viewport`).toBeLessThanOrEqual(c.w + 0.5);
      expect(r.bottom, `${sel} bottom in viewport`).toBeLessThanOrEqual(c.h + 0.5);
    }

    expect(await findOverlaps(page, [TITLE, SCENE, DIALOGUE, BUTTON], { ignoreParentChild: true })).toEqual([]);
    expect(await findHorizontalOverflow(page)).toEqual({ documentOverflow: false, offenders: [] });

    const b = await rect(page, BUTTON);
    expect(b.width).toBeGreaterThanOrEqual(44);
    expect(b.height).toBeGreaterThanOrEqual(44);

    // the button is actually reachable: the element at its centre is the button
    const hit = await page.evaluate(
      ({ sel, x, y }) => {
        const btn = document.querySelector(sel);
        const top = document.elementFromPoint(x, y);
        return !!btn && !!top && (btn === top || btn.contains(top));
      },
      { sel: BUTTON, x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 },
    );
    expect(hit, 'START ADVENTURE is not covered by another element').toBe(true);
  });
}
