import { test, expect, devices, type Locator, type Page } from '@playwright/test';
import { waitForLayoutSettled } from './settle';

// The whole coin, gate, village and shop journey, by mouse on desktop and by touch on a phone:
// a fresh game finds the old key and the coins in the room, goes out through the door and the
// winter world, passes the winter gate into the village, visits the three stalls, buys an affordable
// lantern at the skates and sleds stall, is refused a wool scarf at the souvenir stall, and after a
// reload the screen, the position, the purse and the backpack are all still there. START OVER then
// gives an empty purse and backpack in the room.
const STORAGE_KEY = 'worldseed.gameState.v1';
const START = '[data-start-screen]';
const ROOM = '[data-room-screen]';
const ROOM_READY = '[data-room-viewport][data-canvas-ready="true"]';
const ROOM_CANVAS = `${ROOM} [data-region="viewport"] canvas`;
const BAR = `${ROOM} [data-action-bar]`;
const DIALOGUE_TEXT = '[data-region="dialogue"] [data-dialogue-text]';
const CHOICE = '[data-door-choice]';
const WORLD_CHOICE = '[data-world-choice]';
const WINTER = '[data-winter-screen]';
const WINTER_CANVAS = `${WINTER} [data-region="viewport"] canvas`;
const VILLAGE = '[data-village-screen]';
const VILLAGE_CANVAS = `${VILLAGE} [data-village-viewport] canvas`;
const SHOP = '[data-shop-dialog]';
const PANEL = '[data-shop-panel]';
const PURSE = '[data-shop-purse]';
const MESSAGE = '[data-shop-message]';
const CLOSE = `${PANEL} .shop-dialog__close`;
const START_OVER = '[data-start-over-button]';
const CONFIRM = '[data-confirm-dialog]';
const DOOR = { x: 160, y: 170 };
const TABLE = { x: 240, y: 110 };
const BED = { x: 50, y: 100 };
const PILLOW = { x: 35, y: 90 };
const WINTER_GATE = { x: 160, y: 170 };
// The three village stalls, by their tap points in the village: hot cocoa (top left),
// skates and sleds (top right), souvenirs (bottom left).
const COCOA_STALL = { x: 70, y: 70 };
const SKATES_STALL = { x: 250, y: 70 };
const SOUVENIR_STALL = { x: 70, y: 140 };
const COCOA_GOODS = ['hot-cocoa', 'gingerbread-cookie', 'winter-hat'];
const SOUVENIR_GOODS = ['little-medal', 'wool-scarf'];
const CHEAP_GOOD = 'lantern'; // skates and sleds, 5 coins
const DEAR_GOOD = 'wool-scarf'; // souvenirs, 8 coins
const CHEAP_PRICE = 5;
const COINS_FOUND = 5; // the bed gives 3 coins and the pillow gives 2

type Input = 'mouse' | 'touch';
type Pt = { x: number; y: number };

interface Saved {
  screen: string;
  position: Pt;
  purse: number;
  inventory: { id: string }[];
}

async function saved(page: Page): Promise<Saved | null> {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }, STORAGE_KEY);
}

/** Client point of a world coordinate (320x180), mirroring the canvas's integer zoom. */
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

/** Press a button, row or control with the input under test. */
async function press(page: Page, input: Input, target: Locator): Promise<void> {
  await waitForLayoutSettled(page);
  if (input === 'touch') await target.tap();
  else await target.click();
}

/** Tap a stall in the village, then wait for its shop and the goods it sells. */
async function openStall(page: Page, input: Input, stall: Pt, goods: string[]): Promise<void> {
  await tapWorld(page, input, VILLAGE_CANVAS, stall.x, stall.y);
  await expect(page.locator(PANEL)).toBeVisible({ timeout: 15000 });
  for (const good of goods) {
    await expect(page.locator(`${PANEL} [data-good-id="${good}"]`), `${good} shown`).toBeVisible();
  }
}

async function closeShop(page: Page, input: Input): Promise<void> {
  await press(page, input, page.locator(CLOSE));
  await expect(page.locator(SHOP)).toBeHidden();
}

async function startFreshGame(page: Page, input: Input): Promise<void> {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await waitForLayoutSettled(page);
  await press(page, input, page.getByRole('button', { name: /start adventure/i }));
  await expect(page.locator(START)).toHaveCount(0, { timeout: 5000 });
  await expect(page.locator(ROOM_READY)).toBeVisible({ timeout: 15000 });
}

/** Search an object in the room, then loot it, and wait for the dialogue to name what was taken. */
async function searchAndLoot(
  page: Page,
  input: Input,
  at: Pt & { label: string },
  search: RegExp,
  taken: RegExp,
): Promise<void> {
  await tapWorld(page, input, ROOM_CANVAS, at.x, at.y);
  const bar = page.locator(BAR);
  await expect(bar.locator('[data-action="search"]'), `${at.label}: search shown`).toBeVisible({ timeout: 30000 });
  await press(page, input, bar.locator('[data-action="search"]'));
  const text = page.locator(DIALOGUE_TEXT);
  await expect(text, `${at.label}: search text`).toHaveText(search, { timeout: 10000 });
  await press(page, input, bar.locator('[data-action="loot"]'));
  await expect(text, `${at.label}: loot text`).toHaveText(taken, { timeout: 10000 });
}

function scenario(input: Input): void {
  test(`${input}: find coins, go out, pass the gate, buy the lantern, are refused the scarf, reload with state kept`, async ({ page }) => {
    test.setTimeout(300000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    // a fresh game: the table holds the old key, the bed and the pillow hold the coins
    await startFreshGame(page, input);
    await searchAndLoot(page, input, { ...TABLE, label: 'table' }, /old key/i, /you take .*old key/i);
    await searchAndLoot(page, input, { ...BED, label: 'bed' }, /coins/i, /you take the coins/i);
    await searchAndLoot(page, input, { ...PILLOW, label: 'pillow' }, /pillowcase/i, /you take the coins/i);
    await expect.poll(async () => (await saved(page))?.purse, { timeout: 10000 }).toBe(COINS_FOUND);

    // go out: the door, GO OUTSIDE, then the winter festival
    await tapWorld(page, input, ROOM_CANVAS, DOOR.x, DOOR.y);
    const choice = page.locator(CHOICE);
    await expect(choice).toBeVisible({ timeout: 30000 });
    await press(page, input, choice.locator('[data-action="go"]'));
    await expect(page.locator(WORLD_CHOICE)).toBeVisible();
    await press(page, input, page.locator(`${WORLD_CHOICE} [data-action="winter"]`));
    await expect(page.locator(WINTER)).toBeVisible({ timeout: 30000 });
    await expect(page.locator(WINTER_CANVAS)).toBeVisible();
    await expect(page.locator(ROOM)).toHaveCount(0);

    // pass the winter gate: the boy walks to it and the village opens
    await tapWorld(page, input, WINTER_CANVAS, WINTER_GATE.x, WINTER_GATE.y);
    await expect(page.locator(VILLAGE)).toBeVisible({ timeout: 30000 });
    await expect(page.locator(WINTER)).toHaveCount(0);
    await expect(page.locator(VILLAGE_CANVAS)).toBeVisible();
    await expect.poll(async () => (await saved(page))?.screen).toBe('village');

    // the hot cocoa stall opens its own shop with the purse and its goods, then closes
    await openStall(page, input, COCOA_STALL, COCOA_GOODS);
    await expect(page.locator(PURSE)).toHaveText(String(COINS_FOUND));
    await closeShop(page, input);

    // the skates and sleds stall: an affordable good is bought, the price is spent and the lantern goes into the backpack
    await openStall(page, input, SKATES_STALL, [CHEAP_GOOD]);
    await press(page, input, page.locator(`${PANEL} [data-good-id="${CHEAP_GOOD}"]`));
    await expect.poll(async () => (await saved(page))?.inventory.some((i) => i.id === CHEAP_GOOD), { timeout: 10000 }).toBe(true);
    await expect.poll(async () => (await saved(page))?.purse, { timeout: 10000 }).toBe(COINS_FOUND - CHEAP_PRICE);
    await expect(page.locator(PURSE)).toHaveText(String(COINS_FOUND - CHEAP_PRICE));
    // the backpack already holds what the table gave (the shell, journal, quill and key), plus the lantern
    const idsAfterBuy = (await saved(page))?.inventory.map((i) => i.id) ?? [];
    expect(idsAfterBuy).toContain(CHEAP_GOOD);

    // the souvenir stall: a good too dear for the purse is refused, a message says so, and nothing is spent or added
    await closeShop(page, input);
    await openStall(page, input, SOUVENIR_STALL, SOUVENIR_GOODS);
    await press(page, input, page.locator(`${PANEL} [data-good-id="${DEAR_GOOD}"]`));
    await expect(page.locator(MESSAGE)).not.toBeEmpty();
    await expect(page.locator(PURSE)).toHaveText(String(COINS_FOUND - CHEAP_PRICE));
    await expect.poll(async () => {
      const s = await saved(page);
      return { purse: s?.purse, ids: s?.inventory.map((i) => i.id) };
    }).toEqual({ purse: COINS_FOUND - CHEAP_PRICE, ids: idsAfterBuy });

    // close the shop, and remember where the boy stands in the village
    await closeShop(page, input);
    const before = await saved(page);
    expect(before?.position).toBeDefined();

    // reload: the village comes back with no start screen, the position, the purse and the lantern are kept
    await page.reload();
    await waitForLayoutSettled(page);
    await expect(page.locator(START)).toHaveCount(0);
    await expect(page.locator(VILLAGE)).toBeVisible({ timeout: 15000 });
    await expect(page.locator(VILLAGE_CANVAS)).toBeVisible();
    await expect.poll(async () => (await saved(page))?.screen).toBe('village');
    await expect.poll(async () => (await saved(page))?.position).toEqual(before?.position);
    await expect.poll(async () => (await saved(page))?.purse).toBe(COINS_FOUND - CHEAP_PRICE);
    await expect.poll(async () => (await saved(page))?.inventory.map((i) => i.id)).toEqual(idsAfterBuy);

    // the skates and sleds stall opens again and shows the same purse and the bought lantern is still in the backpack
    await openStall(page, input, SKATES_STALL, [CHEAP_GOOD]);
    await expect(page.locator(PURSE)).toHaveText(String(COINS_FOUND - CHEAP_PRICE));
    await closeShop(page, input);

    // START OVER is on the village: confirming it gives a fresh game with an empty purse and backpack in the room
    const startOver = page.locator(START_OVER);
    await expect(startOver).toBeVisible();
    await press(page, input, startOver);
    const confirm = page.locator(CONFIRM);
    await expect(confirm).toBeVisible();
    await press(page, input, confirm.getByRole('button', { name: 'START OVER' }));
    await expect(confirm).toHaveCount(0);
    await expect(page.locator(VILLAGE)).toHaveCount(0);
    await expect(page.locator(START)).toBeVisible({ timeout: 10000 });
    await press(page, input, page.getByRole('button', { name: /start adventure/i }));
    await expect(page.locator(START)).toHaveCount(0, { timeout: 5000 });
    await expect(page.locator(ROOM_READY)).toBeVisible({ timeout: 15000 });
    await expect.poll(async () => (await saved(page))?.purse, { timeout: 10000 }).toBe(0);
    await expect.poll(async () => (await saved(page))?.inventory, { timeout: 10000 }).toEqual([]);
    await expect(page.locator('[data-item]')).toHaveCount(0);

    expect(errors, errors.join('\n')).toEqual([]);
  });
}

test.describe('village shopping by mouse', () => {
  test.use({ viewport: { width: 1280, height: 800 } });
  scenario('mouse');
});

test.describe('village shopping by touch', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    userAgent: devices['Pixel 7'].userAgent,
    deviceScaleFactor: 2,
  });
  scenario('touch');
});
