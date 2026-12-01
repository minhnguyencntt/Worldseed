import { test, expect, devices, type Page } from '@playwright/test';
import { boysRoom } from '../src/room/rooms/boysRoom';
import { waitForLayoutSettled } from './settle';

// Every interactive room object (including the map) must open its inspect dialog with that
// object's text: clicked on a desktop profile, tapped with real taps on a mobile touch profile.
// The door shows LOOK OUTSIDE / GO OUTSIDE, and a floor tap moves the boy.
const STORAGE_KEY = 'worldseed.gameState.v1';
const ROOM = '[data-room-screen]';
const CANVAS = `${ROOM} [data-region="viewport"] canvas`;
const FLOOR = { x: 220, y: 150 };
/** Tap target diameter in room units the scene uses for objects (radius 18). */
const OBJECT_TAP_DIAMETER = 36;

type Pt = { x: number; y: number };

const PROFILES = [
  { name: 'desktop click', touch: false, viewport: { width: 1366, height: 768 } },
  { name: 'mobile tap 390x844', touch: true, viewport: { width: 390, height: 844 } },
] as const;

async function savedPos(page: Page): Promise<Pt | null> {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw).position ?? null) : null;
  }, STORAGE_KEY);
}

async function enterRoom(page: Page, touch: boolean): Promise<void> {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await waitForLayoutSettled(page);
  const start = page.getByRole('button', { name: /start adventure/i });
  if (touch) await start.tap();
  else await start.click();
  await expect(page.locator('[data-start-screen]')).toHaveCount(0, { timeout: 5000 });
  await expect(page.locator('[data-room-viewport][data-canvas-ready="true"]')).toBeVisible({ timeout: 15000 });
}

async function zoomOf(page: Page): Promise<number> {
  const box = await page.locator(CANVAS).boundingBox();
  if (!box) throw new Error('room canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  return fit >= 1 ? Math.floor(fit) : fit;
}

async function toClient(page: Page, rx: number, ry: number): Promise<Pt> {
  await waitForLayoutSettled(page);
  const box = await page.locator(CANVAS).boundingBox();
  if (!box) throw new Error('room canvas has no box');
  const zoom = await zoomOf(page);
  return { x: box.x + box.width / 2 + (rx - 160) * zoom, y: box.y + box.height / 2 + (ry - 90) * zoom };
}

async function activate(page: Page, touch: boolean, rx: number, ry: number): Promise<void> {
  const p = await toClient(page, rx, ry);
  // The intended target must be the canvas itself: nothing may cover the object.
  const hit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, p);
  expect(hit, `element at (${p.x},${p.y}) must be the canvas`).toBe('CANVAS');
  if (touch) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
}

for (const prof of PROFILES) {
  test.describe(prof.name, () => {
    test.use({
      viewport: prof.viewport,
      ...(prof.touch
        ? { hasTouch: true, isMobile: true, userAgent: devices['Pixel 7'].userAgent, deviceScaleFactor: 2 }
        : {}),
    });

    for (const object of boysRoom.objects.filter((o) => o.id !== 'door')) {
      test(`${object.name} opens its inspect dialog`, async ({ page }) => {
        test.setTimeout(90000);
        await enterRoom(page, prof.touch);
        await activate(page, prof.touch, object.position.x, object.position.y);

        const dialog = page.getByRole('dialog').filter({ hasText: object.inspect });
        await expect(dialog).toBeVisible({ timeout: 30000 });
        await expect(dialog).toContainText(object.inspect);

        if (prof.touch) {
          const zoom = await zoomOf(page);
          expect(OBJECT_TAP_DIAMETER * zoom, `${object.name} tap target in CSS px`).toBeGreaterThanOrEqual(44);
        }

        // Close so the next tap is not blocked by the modal.
        await dialog.getByRole('button', { name: /close/i }).click();
        await expect(dialog).toBeHidden();
      });
    }

    test('the door shows LOOK OUTSIDE and GO OUTSIDE', async ({ page }) => {
      test.setTimeout(90000);
      await enterRoom(page, prof.touch);
      const door = boysRoom.objects.find((o) => o.id === 'door')!;
      await activate(page, prof.touch, door.position.x, door.position.y);

      const dialog = page.locator('[data-door-choice]');
      await expect(dialog).toBeVisible({ timeout: 30000 });
      await expect(dialog.getByRole('button', { name: 'LOOK OUTSIDE' })).toBeVisible();
      await expect(dialog.getByRole('button', { name: 'GO OUTSIDE' })).toBeVisible();
      await dialog.getByRole('button', { name: /close/i }).click();
      await expect(dialog).toBeHidden();
    });

    test('a floor tap moves the boy', async ({ page }) => {
      test.setTimeout(90000);
      await enterRoom(page, prof.touch);
      const before = (await savedPos(page)) ?? { x: 160, y: 130 };
      await activate(page, prof.touch, FLOOR.x, FLOOR.y);
      await expect
        .poll(
          async () => {
            const p = await savedPos(page);
            return p ? Math.hypot(p.x - before.x, p.y - before.y) : 0;
          },
          { timeout: 20000 },
        )
        .toBeGreaterThan(20);
    });
  });
}
