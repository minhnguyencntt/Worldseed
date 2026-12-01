import { test, expect, type Page } from '@playwright/test';
import { boysRoom } from '../src/room/rooms/boysRoom';
import { waitForLayoutSettled } from './settle';

// Desktop mouse only (no touch): floor clicks, every object (including the map), LOOK OUTSIDE then BACK,
// at 1024x768 and 1280x800, from a fresh start and from a restored position (165,135).
const STORAGE_KEY = 'worldseed.gameState.v1';
const ROOM = '[data-room-screen]';
const CANVAS = `${ROOM} [data-region="viewport"] canvas`;
const BAR = `${ROOM} [data-action-bar]`;
const VIEWPORTS = [
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
];
const RESTORED = { x: 165, y: 135 };
const FLOOR_SPOTS = [
  { x: 225, y: 155 },
  { x: 275, y: 145 },
];
const DOOR = boysRoom.objects.find((o) => o.id === 'door')!;
const OBJECTS = boysRoom.objects.filter((o) => o.id !== 'door');

type Pt = { x: number; y: number };

async function savedPos(page: Page): Promise<Pt | null> {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw).position ?? null) : null;
  }, STORAGE_KEY);
}

async function enter(page: Page, restored: boolean): Promise<void> {
  await page.goto('/');
  await page.evaluate(
    ({ key, restored, pos }) => {
      localStorage.clear();
      if (restored) {
        localStorage.setItem(
          key,
          JSON.stringify({ screen: 'room', position: pos, inventory: [], journal: [], looted: [] }),
        );
      }
    },
    { key: STORAGE_KEY, restored, pos: RESTORED },
  );
  await page.reload();
  await waitForLayoutSettled(page);
  await page.getByRole('button', { name: /start adventure/i }).click();
  await expect(page.locator('[data-start-screen]')).toHaveCount(0, { timeout: 5000 });
  await expect(page.locator('[data-room-viewport][data-canvas-ready="true"]')).toBeVisible({ timeout: 15000 });
  await waitForLayoutSettled(page);
}

async function click(page: Page, rx: number, ry: number): Promise<void> {
  await waitForLayoutSettled(page);
  const box = await page.locator(CANVAS).boundingBox();
  if (!box) throw new Error('room canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  const x = box.x + box.width / 2 + (rx - 160) * zoom;
  const y = box.y + box.height / 2 + (ry - 90) * zoom;
  const hit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, { x, y });
  expect(hit, `element at (${x},${y}) must be the canvas`).toBe('CANVAS');
  await page.mouse.click(x, y);
}

async function expectBarFullyVisible(page: Page): Promise<void> {
  await waitForLayoutSettled(page);
  const names = ['inspect', 'search', 'loot'];
  for (const a of names) await expect(page.locator(`${BAR} [data-action="${a}"]`)).toBeVisible({ timeout: 30000 });
  await waitForLayoutSettled(page);
  const r = await page.evaluate((names) => {
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    return {
      vw,
      vh,
      scrollWidth: document.documentElement.scrollWidth,
      boxes: names.map((a) => {
        const el = document.querySelector(`[data-room-screen] [data-action-bar] [data-action="${a}"]`) as HTMLElement;
        const b = el.getBoundingClientRect();
        const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
        return { a, x: b.x, y: b.y, w: b.width, h: b.height, top: hit === el || el.contains(hit) };
      }),
    };
  }, names);
  for (const b of r.boxes) {
    expect(b.w, `${b.a} width`).toBeGreaterThanOrEqual(44);
    expect(b.h, `${b.a} height`).toBeGreaterThanOrEqual(44);
    expect(b.x, `${b.a} left`).toBeGreaterThanOrEqual(-0.5);
    expect(b.y, `${b.a} top`).toBeGreaterThanOrEqual(-0.5);
    expect(b.x + b.w, `${b.a} right`).toBeLessThanOrEqual(r.vw + 0.5);
    expect(b.y + b.h, `${b.a} bottom`).toBeLessThanOrEqual(r.vh + 0.5);
    expect(b.top, `${b.a} topmost at centre`).toBe(true);
  }
  expect(r.scrollWidth).toBeLessThanOrEqual(r.vw);
}

async function floorClicksWalk(page: Page): Promise<void> {
  for (const spot of FLOOR_SPOTS) {
    await click(page, spot.x, spot.y);
    await expect
      .poll(
        async () => {
          const p = await savedPos(page);
          return p ? Math.hypot(p.x - spot.x, p.y - spot.y) : 999;
        },
        { timeout: 20000, message: `boy should end at (${spot.x},${spot.y})` },
      )
      .toBeLessThanOrEqual(8);
  }
}

async function objectsOpen(page: Page): Promise<void> {
  for (const object of OBJECTS) {
    await click(page, object.position.x, object.position.y);
    await expectBarFullyVisible(page);
    await page.locator(`${BAR} [data-action="inspect"]`).click();
    await expect(page.getByLabel('Dialogue', { exact: true })).toContainText(object.inspect, { timeout: 30000 });
  }
}

async function lookOutsideAndBack(page: Page): Promise<void> {
  await click(page, DOOR.position.x, DOOR.position.y);
  const choice = page.locator('[data-door-choice]');
  await expect(choice).toBeVisible({ timeout: 30000 });
  await waitForLayoutSettled(page);
  await choice.locator('[data-action="look"]').click();
  const back = page.locator('[data-action="back"]');
  await expect(back).toBeVisible();
  await waitForLayoutSettled(page);
  await back.click();
  await expect(page.locator('[data-garden-screen]')).toHaveCount(0);
  await expect(page.locator(ROOM)).toBeVisible();
  await expect(page.locator(CANVAS)).toBeVisible();
  await waitForLayoutSettled(page);
}

for (const vp of VIEWPORTS) {
  for (const restored of [false, true]) {
    test.describe(`${vp.width}x${vp.height} mouse, ${restored ? 'restored at (165,135)' : 'fresh'}`, () => {
      test.use({ viewport: vp });

      test('floor, objects, LOOK OUTSIDE and BACK', async ({ page }) => {
        test.setTimeout(240000);
        await enter(page, restored);
        if (restored) {
          const p = await savedPos(page);
          if (p) expect(Math.hypot(p.x - RESTORED.x, p.y - RESTORED.y)).toBeLessThanOrEqual(8);
        }

        await floorClicksWalk(page);
        await objectsOpen(page);

        await lookOutsideAndBack(page);

        // After BACK, clicks still walk and objects still open.
        await floorClicksWalk(page);
        await objectsOpen(page);
      });
    });
  }
}
