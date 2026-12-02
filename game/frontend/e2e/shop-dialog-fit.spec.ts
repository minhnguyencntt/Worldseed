import { test, expect, type Page } from '@playwright/test';
import { waitForLayoutSettled } from './settle';
import { VIEWPORTS } from './viewports';

// The village shop dialog fits every mandatory viewport: the panel does not scroll or clip, every
// good and the CLOSE button are at least 44x44 and on screen, and the purse shows its amount.
// Tapping an unaffordable good shows a refusal and leaves the purse alone.
const STORAGE_KEY = 'worldseed.gameState.v1';
const VILLAGE = '[data-village-screen]';
const VILLAGE_CANVAS = `${VILLAGE} [data-village-viewport] canvas`;
const SHOP = '[data-shop-dialog]';
const PANEL = '[data-shop-panel]';
const PURSE = '[data-shop-purse]';
const MESSAGE = '[data-shop-message]';
const LEFT_STALL = { x: 70, y: 70 };
const RIGHT_STALL = { x: 250, y: 70 }; // skates and sleds: the lantern (5 coins) and the toy sled (9 coins)
const CHEAP_GOOD = 'lantern';
const DEAR_GOOD = 'toy-sled';

// Stalls are tapped with the touchscreen, so this file's browser context takes touch.
test.use({ hasTouch: true });

function seed() {
  return {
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
  };
}

async function tapWorld(page: Page, canvas: string, rx: number, ry: number): Promise<void> {
  await waitForLayoutSettled(page);
  const box = await page.locator(canvas).boundingBox();
  if (!box) throw new Error('canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  await page.touchscreen.tap(box.x + box.width / 2 + (rx - 160) * zoom, box.y + box.height / 2 + (ry - 90) * zoom);
}

async function openShop(page: Page, stall = LEFT_STALL): Promise<void> {
  await page.goto('/');
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [STORAGE_KEY, JSON.stringify(seed())]);
  await page.reload();
  await expect(page.locator(VILLAGE)).toBeVisible({ timeout: 15000 });
  await waitForLayoutSettled(page);
  await tapWorld(page, VILLAGE_CANVAS, stall.x, stall.y);
  await expect(page.locator(PANEL)).toBeVisible({ timeout: 10000 });
}

function inside(box: { x: number; y: number; width: number; height: number }, vp: { width: number; height: number }) {
  return box.x >= 0 && box.y >= 0 && box.x + box.width <= vp.width && box.y + box.height <= vp.height;
}

for (const vp of VIEWPORTS) {
  test(`village shop ${vp.width}x${vp.height}: dialog fits, nothing clipped, touch targets 44px`, async ({ page }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await openShop(page);

    const m = await page.locator(PANEL).evaluate((el) => ({
      sh: el.scrollHeight,
      ch: el.clientHeight,
      sw: el.scrollWidth,
      cw: el.clientWidth,
    }));
    expect(m.sh).toBeLessThanOrEqual(m.ch);
    expect(m.sw).toBeLessThanOrEqual(m.cw);

    const panelBox = await page.locator(PANEL).boundingBox();
    expect(panelBox).not.toBeNull();
    expect(inside(panelBox!, vp)).toBe(true);

    const purse = await page.locator(PURSE).boundingBox();
    expect(purse).not.toBeNull();
    expect(inside(purse!, vp)).toBe(true);
    await expect(page.locator(PURSE)).toContainText('10');

    const goods = page.locator(`${PANEL} [data-good-id]`);
    const count = await goods.count();
    expect(count).toBeGreaterThanOrEqual(2);
    const boxes = [];
    for (let i = 0; i < count; i++) {
      const box = await goods.nth(i).boundingBox();
      expect(box, `good ${i} box`).not.toBeNull();
      expect(box!.width).toBeGreaterThanOrEqual(44);
      expect(box!.height).toBeGreaterThanOrEqual(44);
      expect(inside(box!, vp)).toBe(true);
      boxes.push(box!);
    }
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const overlap =
          a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
        expect(overlap, `goods ${i} and ${j} overlap`).toBe(false);
      }
    }

    const close = page.locator(`${PANEL} button`, { hasText: /^CLOSE$/i });
    const closeBox = await close.boundingBox();
    expect(closeBox).not.toBeNull();
    expect(closeBox!.width).toBeGreaterThanOrEqual(44);
    expect(closeBox!.height).toBeGreaterThanOrEqual(44);
    expect(inside(closeBox!, vp)).toBe(true);
  });
}

test('village shop 320x568: a good the purse cannot pay for is refused and the purse stays', async ({ page }) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 320, height: 568 });
  await openShop(page, RIGHT_STALL);

  // The first purchase is affordable (10 coins, lantern costs 5); the toy sled then costs 9, more than the 5 left.
  await page.locator(`[data-good-id="${CHEAP_GOOD}"]`).click();
  await expect(page.locator(PURSE)).not.toContainText('10');
  await page.locator(`[data-good-id="${DEAR_GOOD}"]`).click();
  await expect(page.locator(MESSAGE)).not.toBeEmpty();
  const purse = await page.locator(PURSE).textContent();
  await page.locator(`[data-good-id="${DEAR_GOOD}"]`).click();
  await expect(page.locator(PURSE)).toHaveText(purse ?? '');
  await expect(page.locator(SHOP)).toBeVisible();
});
