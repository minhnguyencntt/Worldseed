import { test, expect, type Page } from '@playwright/test';
import { waitForLayoutSettled } from './settle';
import { findHorizontalOverflow } from './geometry';

// Phone-size check of the village SHELL button and its hint: a real touch tap on SHELL shows the hint,
// the hint does not overlap the HUD button row, the page has no horizontal overflow, and SHELL is a 44x44 target.
const STORAGE_KEY = 'worldseed.gameState.v1';
const VILLAGE = '[data-village-screen]';
const VILLAGE_CANVAS = `${VILLAGE} [data-village-viewport] canvas`;
const SHELL = `${VILLAGE} [data-action="shell"]`;
const HINT = `${VILLAGE} [data-region="dialogue"] [data-dialogue-text]`;
const HUD_BUTTON = '.hud-button';

// A purse with coins: the shell hint names the shop to spend them at.
const COIN_HINT = /I have a few coins/;

test.use({ hasTouch: true });

const PROFILES = [
  { name: '320x568', width: 320, height: 568 },
  { name: '568x320', width: 568, height: 320 },
];

async function seedVillage(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate(
    (key) =>
      localStorage.setItem(
        key,
        JSON.stringify({
          version: 2,
          started: true,
          world: 'village',
          screen: 'village',
          position: { x: 160, y: 130 },
          facing: 'down',
          doorUnlocked: false,
          dialogueLine: '',
          looted: [],
          lookedUnder: [],
          opened: [],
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

/** A point at the centre of the element, clamped into the visible viewport. */
async function clampedCentre(page: Page, selector: string): Promise<{ x: number; y: number }> {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`${selector} has no box`);
  const size = page.viewportSize();
  if (!size) throw new Error('viewport size is not set');
  const x = Math.min(Math.max(box.x + box.width / 2, 0), size.width - 1);
  const y = Math.min(Math.max(box.y + box.height / 2, 0), size.height - 1);
  return { x: Math.round(x), y: Math.round(y) };
}

for (const profile of PROFILES) {
  test(`village SHELL hint fits and is tappable at ${profile.name}`, async ({ page }) => {
    await page.setViewportSize({ width: profile.width, height: profile.height });
    await seedVillage(page);
    await waitForLayoutSettled(page);

    await expect(page.locator(SHELL)).toBeVisible();
    const shellBox = await page.locator(SHELL).boundingBox();
    if (!shellBox) throw new Error('SHELL has no box');
    expect(shellBox.width, 'SHELL width').toBeGreaterThanOrEqual(44);
    expect(shellBox.height, 'SHELL height').toBeGreaterThanOrEqual(44);

    const tap = await clampedCentre(page, SHELL);
    await page.touchscreen.tap(tap.x, tap.y);

    await expect(page.locator(HINT)).toContainText(COIN_HINT, { timeout: 5000 });
    await waitForLayoutSettled(page);

    // The hint must not overlap any HUD button in the top-right row.
    expect(await page.locator(HUD_BUTTON).count(), 'HUD buttons are mounted').toBeGreaterThan(0);
    const hint = await page.locator(HINT).boundingBox();
    if (!hint) throw new Error('hint has no box');
    for (const hud of await page.locator(HUD_BUTTON).all()) {
      const b = await hud.boundingBox();
      if (!b) continue;
      const overlapX = Math.min(hint.x + hint.width, b.x + b.width) - Math.max(hint.x, b.x);
      const overlapY = Math.min(hint.y + hint.height, b.y + b.height) - Math.max(hint.y, b.y);
      expect(overlapX > 0 && overlapY > 0, 'hint overlaps a HUD button').toBe(false);
    }

    // No horizontal overflow.
    const overflow = await findHorizontalOverflow(page);
    expect(overflow.documentOverflow, 'document has horizontal overflow').toBe(false);
    expect(overflow.offenders, 'elements past the right edge').toEqual([]);
  });
}
