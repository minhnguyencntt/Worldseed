import { test, expect, type Page } from '@playwright/test';
import { waitForLayoutSettled } from './settle';

// Search and loot every lootable object (bookshelf, bed, pillow, table) from a fresh state,
// then check the inventory lists every item with icon, name and description,
// and that each object reports empty.
const ROOM = '[data-room-screen]';
const START = '[data-start-screen]';
const DIALOGUE_TEXT = '[data-region="dialogue"] [data-dialogue-text]';
const BAR = `${ROOM} [data-action-bar]`;

interface LootObject {
  label: string;
  x: number;
  y: number;
  search: RegExp;
  taken: RegExp;
}

const OBJECTS: LootObject[] = [
  { label: 'bookshelf', x: 60, y: 40, search: /letter/i, taken: /you take the letter/i },
  { label: 'bed', x: 50, y: 100, search: /coins/i, taken: /you take the coins/i },
  { label: 'pillow', x: 35, y: 90, search: /pillowcase/i, taken: /you take the coins/i },
  { label: 'table', x: 240, y: 110, search: /game shell/i, taken: /you take the game shell/i },
];

const ITEMS = [
  { id: 'letter', name: 'Letter', desc: 'A sealed letter with a green sprout stamped in the wax.' },
  { id: 'old-book', name: 'Old Book', desc: 'A cracked leather book of tales about the Known world.' },
  { id: 'coins', name: 'Coins', desc: 'A small handful of copper and silver coins.' },
  { id: 'game-shell', name: 'Game Shell', desc: 'A retro handheld console with a cyan-emerald glow and tiny green sprouts.' },
  { id: 'journal', name: 'Journal', desc: 'A leather-bound journal to record the journey.' },
  { id: 'quill', name: 'Quill', desc: 'A feather quill, ready to write.' },
];

async function enterRoom(page: Page): Promise<void> {
  await expect(page.locator(START)).toBeVisible();
  await waitForLayoutSettled(page);
  await page.getByRole('button', { name: /start adventure/i }).click();
  await expect(page.locator(START)).toHaveCount(0, { timeout: 5000 });
  await expect(page.locator(ROOM)).toBeVisible();
  await expect(page.locator(`${ROOM} [data-region="viewport"] canvas`)).toBeVisible();
}

/** Tap a point given in room coordinates (320x180) on the Phaser canvas, mirroring its integer zoom. */
async function tapRoom(page: Page, rx: number, ry: number): Promise<void> {
  await waitForLayoutSettled(page);
  const canvas = page.locator(`${ROOM} [data-region="viewport"] canvas`);
  const box = await canvas.boundingBox();
  if (!box) throw new Error('room canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  await page.mouse.click(box.x + box.width / 2 + (rx - 160) * zoom, box.y + box.height / 2 + (ry - 90) * zoom);
}

/** Tap an object and wait for the boy to arrive (the Inspect/Search/Loot bar shows). */
async function tapObjectAndWaitForBar(page: Page, o: LootObject): Promise<void> {
  await tapRoom(page, o.x, o.y);
  await expect(page.locator(`${BAR} [data-action="search"]`)).toBeVisible({ timeout: 15000 });
}

const VIEWPORTS = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
];

for (const vp of VIEWPORTS) {
test.describe(`search and loot every lootable object at ${vp.width}x${vp.height}`, () => {
  test.use({ viewport: vp });

  test('bookshelf, bed, pillow and table give all six items, then each object is empty', async ({ page }) => {
    test.setTimeout(150000);

    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await waitForLayoutSettled(page);
    await enterRoom(page);

    const text = page.locator(DIALOGUE_TEXT);

    // search and loot each object
    for (const o of OBJECTS) {
      await tapObjectAndWaitForBar(page, o);
      await waitForLayoutSettled(page);
      await page.locator(`${BAR} [data-action="search"]`).click();
      await expect(text, `${o.label}: search text`).toHaveText(o.search, { timeout: 10000 });
      await waitForLayoutSettled(page);
      await page.locator(`${BAR} [data-action="loot"]`).click();
      await expect(text, `${o.label}: loot text`).toHaveText(o.taken, { timeout: 10000 });
    }

    // the bag button must be the topmost element at its center, at least 44x44
    const bag = page.getByRole('button', { name: 'Open inventory' });
    await expect(bag).toBeVisible();
    await waitForLayoutSettled(page);
    await bag.scrollIntoViewIfNeeded();
    await waitForLayoutSettled(page);
    const hit = await bag.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return {
        ok: !!top && (top === el || el.contains(top)),
        topTag: top ? `${top.tagName}.${(top as HTMLElement).className}` : null,
        w: r.width,
        h: r.height,
        inside: r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight,
      };
    });
    expect(hit.ok, `bag button covered by ${hit.topTag}`).toBe(true);
    expect(hit.w).toBeGreaterThanOrEqual(44);
    expect(hit.h).toBeGreaterThanOrEqual(44);
    expect(hit.inside).toBe(true);

    // open the inventory by tapping the bag button
    await waitForLayoutSettled(page);
    await bag.tap().catch(() => bag.click());
    const inventory = page.locator('[data-inventory]');
    await expect(inventory).toBeVisible({ timeout: 15000 });

    for (const item of ITEMS) {
      const row = inventory.locator(`[data-item="${item.id}"]`).first();
      await expect(row, `${item.name} listed`).toBeVisible();
      await expect(row.locator('.inventory__name')).toHaveText(item.name);
      await expect(row.locator('.inventory__desc')).toHaveText(item.desc);
      const icon = row.locator('img.inventory__icon');
      await expect(icon).toBeVisible();
      await expect.poll(() => icon.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    }
    await waitForLayoutSettled(page);
    await inventory.locator('[data-action="close"]:not(.map__close)').click();
    await expect(inventory).toBeHidden();

    // each object now reports empty
    for (const o of OBJECTS) {
      await tapObjectAndWaitForBar(page, o);
      await waitForLayoutSettled(page);
      await page.locator(`${BAR} [data-action="loot"]`).click();
      await expect(text, `${o.label}: empty`).toHaveText(/is empty/i, { timeout: 10000 });
    }
  });
});
}
