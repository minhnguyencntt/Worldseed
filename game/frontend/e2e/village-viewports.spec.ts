import { test, expect, type Page } from '@playwright/test';
import { VIEWPORTS } from './viewports';
import { waitForLayoutSettled } from './settle';
import { findHorizontalOverflow, findOverlaps } from './geometry';

// The village and each of its three shops at every mandatory viewport (plus a landscape phone): no
// horizontal overflow, no overlaps between the main pieces, and no clipped text or control outside the viewport.
const STORAGE_KEY = 'worldseed.gameState.v1';
const VILLAGE = '[data-village-screen]';
const VILLAGE_CANVAS = `${VILLAGE} [data-village-viewport] canvas`;
const SHOP = '[data-shop-dialog]';
const PANEL = '[data-shop-panel]';

// Each stall's tap point in the village, and the goods its shop sells.
const SHOPS = [
  { name: 'hot-cocoa', stall: { x: 70, y: 70 }, goods: ['hot-cocoa', 'gingerbread-cookie', 'winter-hat'] },
  { name: 'skates-and-sleds', stall: { x: 250, y: 70 }, goods: ['lantern', 'ice-skates', 'toy-sled'] },
  { name: 'souvenirs', stall: { x: 70, y: 140 }, goods: ['little-medal', 'wool-scarf', 'water-bottle', 'warm-coat'] },
];

const VILLAGE_OVERLAP = [
  `${VILLAGE} [data-region="viewport"]`,
  `${VILLAGE} [data-region="dialogue"]`,
  `${VILLAGE} [data-region="action"]`,
];
const VILLAGE_CONTROLS = [`${VILLAGE} [data-action="walk"]`, `${VILLAGE} [data-action="shell"]`];

function shopOverlap(goods: string[]): string[] {
  return [
    `${PANEL} [data-shop-purse]`,
    ...goods.map((g) => `${PANEL} [data-good-id="${g}"]`),
    `${PANEL} .shop-dialog__close`,
    `${PANEL} [data-shop-message]`,
  ];
}

function shopControls(goods: string[]): string[] {
  return [...goods.map((g) => `${PANEL} [data-good-id="${g}"]`), `${PANEL} .shop-dialog__close`];
}

async function seedVillage(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate(
    (key) =>
      localStorage.setItem(
        key,
        JSON.stringify({
          version: 2,
          started: true,
          screen: 'village',
          position: { x: 160, y: 130 },
          facing: 'down',
          dialogueLine: '',
          looted: [],
          inventory: [],
          purse: 10,
          journal: [],
        }),
      ),
    STORAGE_KEY,
  );
  await page.reload();
  await waitForLayoutSettled(page);
  await expect(page.locator(VILLAGE)).toBeVisible({ timeout: 15000 });
  await expect(page.locator(VILLAGE_CANVAS)).toBeVisible({ timeout: 15000 });
}

async function openShop(page: Page, stall: { x: number; y: number }): Promise<void> {
  await waitForLayoutSettled(page);
  const box = await page.locator(VILLAGE_CANVAS).boundingBox();
  if (!box) throw new Error('village canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  await page.mouse.click(box.x + box.width / 2 + (stall.x - 160) * zoom, box.y + box.height / 2 + (stall.y - 90) * zoom);
  await expect(page.locator(PANEL)).toBeVisible({ timeout: 15000 });
  await expect(page.locator(SHOP)).toBeVisible();
  await waitForLayoutSettled(page);
}

/** Visible text or control that is clipped by its own box or sits outside the viewport. */
async function findClipping(page: Page, roots: string[]): Promise<string[]> {
  return page.evaluate((roots) => {
    const problems: string[] = [];
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const label = (el: Element): string => {
      const id = el.id ? `#${el.id}` : '';
      const cls = el.classList.length ? `.${Array.from(el.classList).join('.')}` : '';
      return `${el.tagName.toLowerCase()}${id}${cls} "${(el.textContent ?? '').trim().slice(0, 30)}"`;
    };
    for (const root of roots) {
      for (const el of Array.from(document.querySelectorAll(`${root} *`))) {
        const h = el as HTMLElement;
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        const hasText = Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '');
        // A text box that scrolls on purpose (overflow auto or scroll) keeps its long text reachable; it is not clipped.
        const scrollsOnPurpose = ['auto', 'scroll'].includes(getComputedStyle(el).overflowY);
        if (hasText && !scrollsOnPurpose && (h.scrollWidth > h.clientWidth + 1 || h.scrollHeight > h.clientHeight + 1) && h.clientWidth > 0) {
          problems.push(`clipped: ${label(el)} sw=${h.scrollWidth}/${h.clientWidth} sh=${h.scrollHeight}/${h.clientHeight}`);
        }
        if (hasText && (r.left < -0.5 || r.right > vw + 0.5 || r.top < -0.5 || r.bottom > vh + 0.5)) {
          problems.push(`text outside viewport: ${label(el)}`);
        }
      }
    }
    return problems;
  }, roots);
}

async function assertNoProblems(page: Page, overlaps: string[], roots: string[], controls: string[]): Promise<void> {
  await waitForLayoutSettled(page);
  const overflow = await findHorizontalOverflow(page);
  const pairs = await findOverlaps(page, overlaps);
  const clipping = await findClipping(page, roots);
  const controlProblems = await page.evaluate((controls) => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const out: string[] = [];
    for (const sel of controls) {
      for (const el of Array.from(document.querySelectorAll(sel))) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        if (r.left < -0.5 || r.top < -0.5 || r.right > vw + 0.5 || r.bottom > vh + 0.5) {
          out.push(`control outside viewport: ${sel} ${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`);
        }
      }
    }
    return out;
  }, controls);
  const problems = [
    ...(overflow.documentOverflow ? ['document scrolls horizontally'] : []),
    ...overflow.offenders.map((o) => `wider than the viewport: ${o}`),
    ...pairs.map(([a, b]) => `overlap: ${a} x ${b}`),
    ...clipping,
    ...controlProblems,
  ];
  expect(problems, problems.join('\n')).toEqual([]);
}

for (const vp of VIEWPORTS) {
  const size = `${vp.width}x${vp.height}`;

  test(`village at ${size}: no overflow, overlap or clipping`, async ({ page }) => {
    test.setTimeout(90000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await seedVillage(page);
    await assertNoProblems(page, VILLAGE_OVERLAP, [`${VILLAGE} [data-region="dialogue"]`, `${VILLAGE} [data-region="action"]`], VILLAGE_CONTROLS);
    expect(errors, errors.join('\n')).toEqual([]);
  });

  for (const shop of SHOPS) {
    test(`shop ${shop.name} at ${size}: no overflow, overlap or clipping`, async ({ page }) => {
      test.setTimeout(90000);
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await seedVillage(page);
      await openShop(page, shop.stall);
      await assertNoProblems(page, shopOverlap(shop.goods), [PANEL], shopControls(shop.goods));
      expect(errors, errors.join('\n')).toEqual([]);
    });
  }
}
