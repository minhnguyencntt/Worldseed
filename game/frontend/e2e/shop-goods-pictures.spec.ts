import { test, expect, type Locator, type Page } from '@playwright/test';
import { waitForLayoutSettled } from './settle';
import { findHorizontalOverflow } from './geometry';

// The Water Bottle and Warm Coat show their pictures in the Souvenir Shop and, once bought, in the
// Backpack. Each picture has loaded (not an empty box), the shop goods and backpack rows stay inside
// the screen with no horizontal overflow, and a save that already owns the two goods shows the same
// pictures in the Backpack.
const STORAGE_KEY = 'worldseed.gameState.v1';
const VILLAGE = '[data-village-screen]';
const VILLAGE_CANVAS = `${VILLAGE} [data-village-viewport] canvas`;
const SHOP = '[data-shop-dialog]';
const PANEL = '[data-shop-panel]';
const PURSE = '[data-shop-purse]';
const CLOSE = `${PANEL} .shop-dialog__close`;
const BACKPACK = '[data-inventory]';
const SOUVENIR_STALL = { x: 70, y: 140 };
const NEW_GOODS = ['water-bottle', 'warm-coat'];
const VIEWPORTS = [
  { width: 320, height: 568 },
  { width: 568, height: 320 },
];

// Stalls and the bag are tapped with the touchscreen, so this file's browser context takes touch.
test.use({ hasTouch: true });

function seed(purse: number, inventory: { id: string; name: string; description: string; icon: string }[] = []) {
  return {
    version: 2,
    started: true,
    screen: 'village',
    position: { x: 160, y: 130 },
    facing: 'down',
    dialogueLine: '',
    looted: [],
    inventory,
    purse,
    journal: [],
  };
}

/** A save from before the pictures existed: the two goods were already in the backpack. */
function ownedBeforePictures() {
  return seed(0, [
    { id: 'water-bottle', name: 'Water Bottle', description: 'A tin bottle with a cork stopper, filled at the village well.', icon: 'water-bottle' },
    { id: 'warm-coat', name: 'Warm Coat', description: 'A thick wool coat with deep pockets, lined against the winter wind.', icon: 'warm-coat' },
  ]);
}

async function startSavedGame(page: Page, save: ReturnType<typeof seed>): Promise<void> {
  await page.goto('/');
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [STORAGE_KEY, JSON.stringify(save)]);
  await page.reload();
  await expect(page.locator(VILLAGE)).toBeVisible({ timeout: 15000 });
  await waitForLayoutSettled(page);
}

async function tapVillage(page: Page, rx: number, ry: number): Promise<void> {
  await waitForLayoutSettled(page);
  const box = await page.locator(VILLAGE_CANVAS).boundingBox();
  if (!box) throw new Error('village canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  await page.touchscreen.tap(box.x + box.width / 2 + (rx - 160) * zoom, box.y + box.height / 2 + (ry - 90) * zoom);
}

/** A picture counts as loaded when the browser decoded it and it takes up room on screen. */
async function expectLoadedPicture(img: Locator, label: string): Promise<void> {
  await expect(img, `${label} picture element`).toHaveCount(1);
  await expect
    .poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0 && el.naturalHeight > 0), {
      message: `${label} picture loaded`,
      timeout: 10000,
    })
    .toBe(true);
  const box = await img.boundingBox();
  expect(box, `${label} picture box`).not.toBeNull();
  expect(box!.width, `${label} picture width`).toBeGreaterThan(0);
  expect(box!.height, `${label} picture height`).toBeGreaterThan(0);
}

function inside(box: { x: number; y: number; width: number; height: number }, vp: { width: number; height: number }) {
  return box.x >= 0 && box.y >= 0 && box.x + box.width <= vp.width && box.y + box.height <= vp.height;
}

for (const vp of VIEWPORTS) {
  test.describe(`shop and backpack pictures at ${vp.width}x${vp.height}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('the Souvenir Shop shows both pictures, then the Backpack shows them for the bought goods', async ({ page }) => {
      test.setTimeout(90000);
      await startSavedGame(page, seed(10));
      await tapVillage(page, SOUVENIR_STALL.x, SOUVENIR_STALL.y);
      await expect(page.locator(PANEL)).toBeVisible({ timeout: 10000 });

      for (const id of NEW_GOODS) {
        await expectLoadedPicture(page.locator(`${PANEL} [data-good-id="${id}"] img`), `shop ${id}`);
      }

      // The shop panel stays on screen and does not overflow sideways. On short landscape screens it
      // scrolls as a whole (its goods rows keep their 44px height), so each row is brought into view first.
      const m = await page.locator(PANEL).evaluate((el) => ({
        sw: el.scrollWidth,
        cw: el.clientWidth,
      }));
      expect(m.sw).toBeLessThanOrEqual(m.cw);
      const panelBox = await page.locator(PANEL).boundingBox();
      expect(inside(panelBox!, vp)).toBe(true);
      for (const id of NEW_GOODS) {
        const rowLocator = page.locator(`${PANEL} [data-good-id="${id}"]`);
        await rowLocator.scrollIntoViewIfNeeded();
        const row = await rowLocator.boundingBox();
        expect(row, `${id} row`).not.toBeNull();
        expect(inside(row!, vp), `${id} row on screen`).toBe(true);
      }
      expect((await findHorizontalOverflow(page)).documentOverflow).toBe(false);

      // Buy both: 3 + 5 coins from a purse of 10.
      await page.locator(`${PANEL} [data-good-id="water-bottle"]`).tap();
      await expect(page.locator(PURSE)).toContainText('7');
      await page.locator(`${PANEL} [data-good-id="warm-coat"]`).tap();
      await expect(page.locator(PURSE)).toContainText('2');

      await page.locator(CLOSE).tap();
      await expect(page.locator(SHOP)).toHaveCount(0);

      await page.getByRole('button', { name: 'Open inventory' }).tap();
      const backpack = page.locator(BACKPACK);
      await expect(backpack).toBeVisible({ timeout: 10000 });
      await waitForLayoutSettled(page);
      for (const id of NEW_GOODS) {
        const row = backpack.locator(`[data-item="${id}"]`);
        await expect(row, `${id} row`).toBeVisible();
        await expectLoadedPicture(row.locator('img'), `backpack ${id}`);
        const rowBox = await row.boundingBox();
        expect(inside(rowBox!, vp), `${id} row on screen`).toBe(true);
      }
      expect((await findHorizontalOverflow(page)).documentOverflow).toBe(false);
    });

    test('a save that already owns the goods shows their pictures in the Backpack', async ({ page }) => {
      test.setTimeout(90000);
      await startSavedGame(page, ownedBeforePictures());
      await page.getByRole('button', { name: 'Open inventory' }).tap();
      const backpack = page.locator(BACKPACK);
      await expect(backpack).toBeVisible({ timeout: 10000 });
      await waitForLayoutSettled(page);
      for (const id of NEW_GOODS) {
        const row = backpack.locator(`[data-item="${id}"]`);
        await expect(row, `${id} row`).toBeVisible();
        await expectLoadedPicture(row.locator('img'), `saved ${id}`);
      }
    });
  });
}
