import { test, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VIEWPORTS } from './viewports';

// Inventory and journey panes at the eight required viewports, with many entries: each pane fits the
// viewport, scrolls inside itself (not the page), CLOSE is >= 44x44 and exactly one primary button shows.
// Self-contained: seeds its own storage in its own browser context and needs no other spec.
const STORAGE_KEY = 'worldseed.gameState.v1';
const ROOM = '[data-room-screen]';
const START = '[data-start-screen]';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SHOTS_DIR = path.join(__dirname, 'screenshots');

const ITEM_ICONS = ['letter', 'old-book', 'travel-cloak', 'coins', 'game-shell', 'journal', 'quill'];

function seed() {
  const inventory = Array.from({ length: 40 }, (_, i) => ({
    id: `seed-item-${i}`,
    name: `Seeded item number ${i + 1} with a rather long name to wrap`,
    description: `Description ${i + 1}: a long line of text that has to wrap inside the pane and never overflow sideways, ` +
      'even on the narrowest phone screen.',
    icon: ITEM_ICONS[i % ITEM_ICONS.length],
  }));
  const journal = Array.from({ length: 60 }, (_, i) => `Journal entry ${i + 1}: the boy wrote down something long enough to wrap onto more than one line.`);
  return { position: { x: 160, y: 120 }, looted: [], inventory, journal };
}

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  page.on('requestfailed', (r) => errors.push(`requestfailed: ${r.url()}`));
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(`http ${r.status()}: ${r.url()}`);
  });
  return errors;
}

async function tapRoom(page: Page, rx: number, ry: number): Promise<void> {
  const canvas = page.locator(`${ROOM} [data-region="viewport"] canvas`);
  const box = await canvas.boundingBox();
  if (!box) throw new Error('room canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  await page.mouse.click(box.x + box.width / 2 + (rx - 160) * zoom, box.y + box.height / 2 + (ry - 90) * zoom);
}

async function checkPane(page: Page, kind: 'inventory' | 'journey', size: string): Promise<void> {
  const root = page.locator(`[data-${kind}]`);
  await expect(root).toBeVisible({ timeout: 15000 });
  await page.waitForTimeout(300);
  mkdirSync(SHOTS_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS_DIR, `panes-${kind}-${size}.png`) });

  const geo = await page.evaluate((k) => {
    const doc = document.documentElement;
    const panel = document.querySelector(`.${k}__panel`) as HTMLElement;
    const scroll = document.querySelector(`.${k}__scroll`) as HTMLElement;
    const pr = panel.getBoundingClientRect();
    scroll.scrollTop = 0;
    const before = scroll.scrollTop;
    scroll.scrollTop = 200;
    const after = scroll.scrollTop;
    const primary = Array.from(document.querySelectorAll<HTMLElement>('.start-button')).filter((b) => {
      const r = b.getBoundingClientRect();
      const cs = getComputedStyle(b);
      return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
    }).length;
    return {
      panel: { left: pr.left, top: pr.top, right: pr.right, bottom: pr.bottom },
      scrollClient: scroll.clientHeight,
      scrollHeight: scroll.scrollHeight,
      scrolled: after > before,
      overflowY: getComputedStyle(scroll).overflowY,
      docScrollW: doc.scrollWidth,
      docClientW: doc.clientWidth,
      docScrollH: doc.scrollHeight,
      docClientH: doc.clientHeight,
      winScrollY: window.scrollY,
      vw: window.innerWidth,
      vh: window.innerHeight,
      primary,
    };
  }, kind);

  expect(geo.docScrollW, `${kind}: no horizontal page scroll`).toBeLessThanOrEqual(geo.docClientW);
  expect(geo.docScrollH, `${kind}: no vertical page scroll`).toBeLessThanOrEqual(geo.docClientH);
  expect(geo.winScrollY, `${kind}: page did not scroll`).toBe(0);
  expect(geo.panel.left, `${kind}: panel inside viewport (left)`).toBeGreaterThanOrEqual(-0.5);
  expect(geo.panel.top, `${kind}: panel inside viewport (top)`).toBeGreaterThanOrEqual(-0.5);
  expect(geo.panel.right, `${kind}: panel inside viewport (right)`).toBeLessThanOrEqual(geo.vw + 0.5);
  expect(geo.panel.bottom, `${kind}: panel inside viewport (bottom)`).toBeLessThanOrEqual(geo.vh + 0.5);
  expect(geo.scrollHeight, `${kind}: list has more content than fits`).toBeGreaterThan(geo.scrollClient);
  expect(['auto', 'scroll'], `${kind}: list scrolls inside itself`).toContain(geo.overflowY);
  expect(geo.scrolled, `${kind}: list scrollTop moves`).toBe(true);
  expect(geo.primary, `${kind}: one visible primary button`).toBe(1);

  const close = root.locator('[data-action="close"]');
  await expect(close).toBeVisible();
  const box = await close.boundingBox();
  expect(box, `${kind}: CLOSE has a box`).not.toBeNull();
  expect(box!.width, `${kind}: CLOSE width >= 44`).toBeGreaterThanOrEqual(44);
  expect(box!.height, `${kind}: CLOSE height >= 44`).toBeGreaterThanOrEqual(44);
  expect(box!.x).toBeGreaterThanOrEqual(-0.5);
  expect(box!.y).toBeGreaterThanOrEqual(-0.5);
  expect(box!.x + box!.width).toBeLessThanOrEqual(geo.vw + 0.5);
  expect(box!.y + box!.height).toBeLessThanOrEqual(geo.vh + 0.5);
}

test('the panes spec covers the 8 required viewports', () => {
  const sizes = VIEWPORTS.map((v) => `${v.width}x${v.height}`).sort();
  expect(sizes).toEqual(
    ['320x568', '375x667', '390x844', '430x932', '768x1024', '844x390', '1366x768', '1920x1080'].sort(),
  );
});

for (const vp of VIEWPORTS) {
  const size = `${vp.width}x${vp.height}`;
  test.describe(`panes at ${size}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('inventory and journey pane fit, scroll inside, CLOSE >= 44px, one primary button', async ({ page }) => {
      test.setTimeout(90000);
      const errors = collectErrors(page);

      // own storage per test: seed before any page script runs, only when nothing is saved yet
      await page.addInitScript(
        ([key, data]) => {
          if (localStorage.getItem(key) === null) localStorage.setItem(key, data);
        },
        [STORAGE_KEY, JSON.stringify(seed())] as [string, string],
      );
      await page.goto('/');
      await expect(page.locator(START)).toBeVisible();
      await page.getByRole('button', { name: /start adventure/i }).click();
      await expect(page.locator(START)).toHaveCount(0, { timeout: 5000 });
      await expect(page.locator(ROOM)).toBeVisible();
      await expect(page.locator(`${ROOM} [data-region="viewport"] canvas`)).toBeVisible({ timeout: 10000 });
      await page.evaluate(() => document.fonts.ready);

      // inventory: tap the backpack, the boy walks there, the pane opens
      await tapRoom(page, 110, 150);
      await checkPane(page, 'inventory', size);
      await page.locator('[data-inventory] [data-action="close"]').click();
      await expect(page.locator('[data-inventory]')).toBeHidden();

      // journey pane: tap the signboard
      await page.locator('[data-signboard] .signboard__title').click();
      await checkPane(page, 'journey', size);
      await page.locator('[data-journey] [data-action="close"]').click();
      await expect(page.locator('[data-journey]')).toBeHidden();

      expect(errors).toEqual([]);
    });
  });
}
