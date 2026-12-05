import { test, expect, type Page } from '@playwright/test';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VIEWPORTS } from './viewports';

// Full room flow at each of the eight required viewports: walk, inspect, search, loot, inventory,
// journey pane, reload. Any console error, page error, failed request or HTTP >= 400 fails the run.
const ROOM = '[data-room-screen]';
const START = '[data-start-screen]';
const DIALOGUE_TEXT = '[data-region="dialogue"] [data-dialogue-text]';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SHOTS_DIR = path.join(__dirname, 'screenshots');

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console error: ${m.text()}`);
  });
  page.on('requestfailed', (r) => errors.push(`requestfailed: ${r.url()} ${r.failure()?.errorText ?? ''}`));
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(`http ${r.status()}: ${r.url()}`);
  });
  return errors;
}

async function enterRoom(page: Page): Promise<void> {
  await expect(page.locator(START)).toBeVisible();
  await page.getByRole('button', { name: /start adventure/i }).click();
  await expect(page.locator(START)).toHaveCount(0, { timeout: 5000 });
  await expect(page.locator(ROOM)).toBeVisible();
  await expect(page.locator(`${ROOM} [data-region="viewport"] canvas`)).toBeVisible({ timeout: 10000 });
}

async function tapRoom(page: Page, rx: number, ry: number): Promise<void> {
  const canvas = page.locator(`${ROOM} [data-region="viewport"] canvas`);
  const box = await canvas.boundingBox();
  if (!box) throw new Error('room canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  await page.mouse.click(box.x + box.width / 2 + (rx - 160) * zoom, box.y + box.height / 2 + (ry - 90) * zoom);
}

async function tapObjectAndWaitForBar(page: Page, rx: number, ry: number): Promise<void> {
  await tapRoom(page, rx, ry);
  await expect(page.locator(`${ROOM} [data-action-bar] [data-action="search"]`)).toBeVisible({ timeout: 15000 });
}

test('the flow spec uses the 8 required viewports', () => {
  expect(VIEWPORTS.map((v) => `${v.width}x${v.height}`).sort()).toEqual(
    ['320x568', '375x667', '390x844', '430x932', '768x1024', '844x390', '1366x768', '1920x1080'].sort(),
  );
});

for (const vp of VIEWPORTS) {
  const size = `${vp.width}x${vp.height}`;
  test.describe(`room flow at ${size}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('walk, inspect, search, loot, inventory, journey pane and reload with a clean console', async ({ page }) => {
      test.setTimeout(120000);
      const errors = collectErrors(page);

      await page.goto('/');
      await page.evaluate(() => localStorage.clear());
      await page.reload();
      await enterRoom(page);

      // walk
      await tapRoom(page, 200, 150);
      // the position is saved only when the boy settles on a cell, so wait for it to leave the spawn
      await expect
        .poll(
          () =>
            page.evaluate(() => {
              const raw = localStorage.getItem('worldseed.gameState.v1');
              if (!raw) return false;
              const p = JSON.parse(raw).position;
              return !!p && (p.x !== 160 || p.y !== 130);
            }),
          { timeout: 15000 },
        )
        .toBe(true);

      // inspect, search, loot the wardrobe
      await tapObjectAndWaitForBar(page, 270, 50);
      const bar = page.locator(`${ROOM} [data-action-bar]`);
      const text = page.locator(DIALOGUE_TEXT);
      await bar.locator('[data-action="inspect"]').click();
      await expect(text).not.toHaveText('', { timeout: 10000 });
      await bar.locator('[data-action="search"]').click();
      await expect(text).toHaveText(/travel cloak/i, { timeout: 10000 });
      await bar.locator('[data-action="loot"]').click();
      await expect(text).toHaveText(/you take the travel cloak/i, { timeout: 10000 });

      // inventory
      await page.getByRole('button', { name: 'Open inventory' }).click();
      const inventory = page.locator('[data-inventory]');
      await expect(inventory).toBeVisible({ timeout: 15000 });
      await expect(inventory.locator('[data-item="travel-cloak"]')).toHaveCount(1);
      await inventory.locator('[data-action="close"]:not(.map__close)').click();
      await expect(inventory).toBeHidden();

      // journey pane
      await page.locator('[data-signboard] .signboard__title').click();
      const journey = page.locator('[data-journey]');
      await expect(journey).toBeVisible({ timeout: 10000 });
      await journey.locator('[data-action="close"]').click();
      await expect(journey).toBeHidden();

      // screenshot of the room at this viewport
      mkdirSync(SHOTS_DIR, { recursive: true });
      const shot = path.join(SHOTS_DIR, `flow-${size}.png`);
      await page.screenshot({ path: shot });
      expect(existsSync(shot), `${size}: screenshot saved at ${shot}`).toBe(true);

      // reload: the page still loads and the room opens again
      await page.reload();
      await enterRoom(page);

      expect(errors, `${size}: console errors, page errors or failed requests:\n${errors.join('\n')}`).toEqual([]);
    });
  });
}
