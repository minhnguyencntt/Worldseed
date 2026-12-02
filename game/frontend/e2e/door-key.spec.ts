import { test, expect, devices, type Locator, type Page } from '@playwright/test';
import { waitForLayoutSettled } from './settle';

// The key and the door, by mouse and by touch: the door is locked without the key,
// the boy searches and loots the table for the old key, goes outside through the door,
// and after a reload the door still works.
const STORAGE_KEY = 'worldseed.gameState.v1';
const START = '[data-start-screen]';
const ROOM = '[data-room-screen]';
const GARDEN = '[data-garden-screen]';
const ROOM_READY = '[data-room-viewport][data-canvas-ready="true"]';
const ROOM_CANVAS = `${ROOM} [data-region="viewport"] canvas`;
const GARDEN_CANVAS = `${GARDEN} [data-region="viewport"] canvas`;
const BAR = `${ROOM} [data-action-bar]`;
const CHOICE = '[data-door-choice]';
const DIALOGUE_TEXT = '[data-region="dialogue"] [data-dialogue-text]';
const DOOR = { x: 160, y: 170 };
const TABLE = { x: 240, y: 110 };
const COTTAGE_DOOR = { x: 165, y: 95 };

type Input = 'mouse' | 'touch';
type Pt = { x: number; y: number };

async function saved(page: Page): Promise<{ screen: string } | null> {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }, STORAGE_KEY);
}

/** Client point of a room/garden coordinate (320x180), mirroring the canvas's integer zoom. */
async function worldPoint(page: Page, canvas: string, rx: number, ry: number): Promise<Pt> {
  await waitForLayoutSettled(page);
  const box = await page.locator(canvas).boundingBox();
  if (!box) throw new Error(`${canvas} has no box`);
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  return { x: box.x + box.width / 2 + (rx - 160) * zoom, y: box.y + box.height / 2 + (ry - 90) * zoom };
}

async function tapWorld(page: Page, input: Input, canvas: string, rx: number, ry: number): Promise<void> {
  const p = await worldPoint(page, canvas, rx, ry);
  if (input === 'touch') await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
}

/** Press a button or control with the input under test. */
async function press(page: Page, input: Input, target: Locator): Promise<void> {
  await waitForLayoutSettled(page);
  if (input === 'touch') await target.tap();
  else await target.click();
}

async function startGame(page: Page, input: Input): Promise<void> {
  await waitForLayoutSettled(page);
  await press(page, input, page.getByRole('button', { name: /start adventure/i }));
  await expect(page.locator(START)).toHaveCount(0, { timeout: 5000 });
}

async function startFreshGame(page: Page, input: Input): Promise<void> {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await startGame(page, input);
  await expect(page.locator(ROOM_READY)).toBeVisible({ timeout: 15000 });
}

function scenario(input: Input): void {
  test(`${input}: locked without the key, key from the table, out through the door, and out again after reload`, async ({ page }) => {
    test.setTimeout(240000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    const choice = page.locator(CHOICE);
    const go = choice.locator('[data-action="go"]');
    const locked = choice.locator('[data-locked-line]');
    const close = choice.locator('[data-action="close"]');

    // a fresh game: the door is locked, so the choice offers no way outside
    await startFreshGame(page, input);
    await tapWorld(page, input, ROOM_CANVAS, DOOR.x, DOOR.y);
    await expect(choice).toBeVisible({ timeout: 30000 });
    await expect(locked).toBeVisible();
    await expect(locked).toContainText(/locked/i);
    await expect(go).toHaveCount(0);
    // the same locked line is in the dialogue panel, so it is still there after the choice closes
    await press(page, input, close);
    await expect(choice).toBeHidden();
    await expect(page.locator(DIALOGUE_TEXT)).toContainText(/locked/i);

    // search and loot the table: the old key is among its items
    await tapWorld(page, input, ROOM_CANVAS, TABLE.x, TABLE.y);
    const bar = page.locator(BAR);
    await expect(bar.locator('[data-action="search"]')).toBeVisible({ timeout: 30000 });
    await press(page, input, bar.locator('[data-action="search"]'));
    const text = page.locator(DIALOGUE_TEXT);
    await expect(text).toHaveText(/old key/i, { timeout: 10000 });
    await press(page, input, bar.locator('[data-action="loot"]'));
    await expect(text).toHaveText(/you take .*old key/i, { timeout: 10000 });

    // tap the door again: GO OUTSIDE is there and works, the locked line is gone
    await tapWorld(page, input, ROOM_CANVAS, DOOR.x, DOOR.y);
    await expect(choice).toBeVisible({ timeout: 30000 });
    await expect(go).toBeVisible();
    await expect(locked).toBeHidden();
    await press(page, input, go);
    await expect(page.locator(GARDEN)).toBeVisible({ timeout: 30000 });
    await expect(page.locator(ROOM)).toHaveCount(0);
    await expect(page.locator(GARDEN_CANVAS)).toBeVisible();
    await expect.poll(async () => (await saved(page))?.screen).toBe('garden');

    // reload: a saved game resumes on the garden without the start button, and the boy can
    // still go back in and out through the door
    await page.reload();
    await waitForLayoutSettled(page);
    await expect(page.locator(START)).toHaveCount(0, { timeout: 5000 });
    await expect(page.locator(GARDEN_CANVAS)).toBeVisible({ timeout: 15000 });
    await expect(page.locator(ROOM)).toHaveCount(0);

    await tapWorld(page, input, GARDEN_CANVAS, COTTAGE_DOOR.x, COTTAGE_DOOR.y);
    await expect(page.locator(ROOM)).toBeVisible({ timeout: 30000 });
    await expect(page.locator(ROOM_READY)).toBeVisible({ timeout: 15000 });

    await tapWorld(page, input, ROOM_CANVAS, DOOR.x, DOOR.y);
    await expect(choice).toBeVisible({ timeout: 30000 });
    await expect(go).toBeVisible();
    await expect(locked).toBeHidden();
    await press(page, input, go);
    await expect(page.locator(GARDEN)).toBeVisible({ timeout: 30000 });
    await expect(page.locator(GARDEN_CANVAS)).toBeVisible();
    await expect.poll(async () => (await saved(page))?.screen).toBe('garden');

    expect(errors).toEqual([]);
  });
}

test.describe('door and key by mouse', () => {
  test.use({ viewport: { width: 1280, height: 800 } });
  scenario('mouse');
});

test.describe('door and key by touch', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    userAgent: devices['Pixel 7'].userAgent,
    deviceScaleFactor: 2,
  });
  scenario('touch');
});
