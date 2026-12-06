import { test, expect, type Page } from '@playwright/test';
import { waitForLayoutSettled } from './settle';

// A door tap, and a floor tap by the door, with the touchscreen after the viewport changes
// between portrait (320x568) and landscape (568x320): the LOOK OUTSIDE / GO OUTSIDE choice
// shows and sits inside the viewport.
const STORAGE_KEY = 'worldseed.gameState.v1';
const ROOM = '[data-room-screen]';
const ROOM_CANVAS = `${ROOM} [data-region="viewport"] canvas`;
const ROOM_READY = '[data-room-viewport][data-canvas-ready="true"]';
const CHOICE = '[data-door-choice]';
const DOOR = { x: 160, y: 170 };
const FLOOR_NEAR_DOOR = { x: 146, y: 176 };

test.use({ hasTouch: true });

type Pt = { x: number; y: number };

/** Client point of a room coordinate (320x180), mirroring the canvas's integer zoom, clamped to the viewport. */
async function clientPoint(page: Page, rx: number, ry: number): Promise<Pt> {
  await waitForLayoutSettled(page);
  const box = await page.locator(ROOM_CANVAS).boundingBox();
  if (!box) throw new Error('room canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  const vp = page.viewportSize()!;
  const x = box.x + box.width / 2 + (rx - 160) * zoom;
  const y = box.y + box.height / 2 + (ry - 90) * zoom;
  return {
    x: Math.min(Math.max(x, 0), vp.width - 1),
    y: Math.min(Math.max(y, 0), vp.height - 1),
  };
}

async function enterRoom(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate((key) => {
    localStorage.setItem(
      key,
      JSON.stringify({
        version: 2,
        started: true,
        screen: 'room',
        position: { x: 160, y: 120 },
        facing: 'down',
        doorUnlocked: true,
        dialogueLine: '',
        looted: [],
        inventory: [],
        journal: [],
      }),
    );
  }, STORAGE_KEY);
  await page.reload();
  // A started save resumes straight into the room: no start button to press.
  await expect(page.locator(ROOM_CANVAS)).toBeVisible({ timeout: 15000 });
  await expect(page.locator(ROOM_READY)).toBeVisible({ timeout: 15000 });
  await waitForLayoutSettled(page);
}

async function resize(page: Page, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height });
  await waitForLayoutSettled(page);
}

async function expectChoiceInViewport(page: Page): Promise<void> {
  const choice = page.locator(CHOICE);
  await expect(choice).toBeVisible({ timeout: 30000 });
  const box = await choice.boundingBox();
  const vp = page.viewportSize()!;
  expect(box, 'door choice has a box').not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(-0.5);
  expect(box!.y).toBeGreaterThanOrEqual(-0.5);
  expect(box!.x + box!.width).toBeLessThanOrEqual(vp.width + 0.5);
  expect(box!.y + box!.height).toBeLessThanOrEqual(vp.height + 0.5);
}

const PORTRAIT = { width: 320, height: 568 };
const LANDSCAPE = { width: 568, height: 320 };

const directions = [
  { name: 'portrait to landscape', from: PORTRAIT, to: LANDSCAPE },
  { name: 'landscape to portrait', from: LANDSCAPE, to: PORTRAIT },
];

for (const dir of directions) {
  test.describe(`door tap ${dir.name}`, () => {
    test.use({ viewport: dir.from });

    test('a touch on the door shows the LOOK OUTSIDE / GO OUTSIDE choice inside the viewport', async ({ page }) => {
      await enterRoom(page);
      await resize(page, dir.to.width, dir.to.height);
      const p = await clientPoint(page, DOOR.x, DOOR.y);
      await page.touchscreen.tap(p.x, p.y);
      await expectChoiceInViewport(page);
    });

    test('a touch on the floor near the door shows the LOOK OUTSIDE / GO OUTSIDE choice inside the viewport', async ({ page }) => {
      await enterRoom(page);
      await resize(page, dir.to.width, dir.to.height);
      const p = await clientPoint(page, FLOOR_NEAR_DOOR.x, FLOOR_NEAR_DOOR.y);
      await page.touchscreen.tap(p.x, p.y);
      await expectChoiceInViewport(page);
    });
  });
}
