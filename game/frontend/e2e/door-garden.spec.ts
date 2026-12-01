import { test, expect, devices, type Page } from '@playwright/test';
import { waitForLayoutSettled } from './settle';

// Whole touch flow on a mobile profile, using tap() only:
// floor + object taps, bag button, door choice, LOOK OUTSIDE, GO OUTSIDE,
// garden walking, going back in, and reload keeping state.
const STORAGE_KEY = 'worldseed.gameState.v1';
const ROOM = '[data-room-screen]';
const GARDEN = '[data-garden-screen]';
const ROOM_CANVAS = `${ROOM} [data-region="viewport"] canvas`;
const GARDEN_CANVAS = `${GARDEN} [data-region="viewport"] canvas`;
const DOOR = { x: 160, y: 170 };
const GARDEN_SPAWN = { x: 165, y: 105 };

type Pt = { x: number; y: number };
type Saved = { screen: string; position: Pt; inventory: unknown[]; journal: string[]; looted: string[] };

test.use({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
  userAgent: devices['Pixel 7'].userAgent,
  deviceScaleFactor: 2,
});

async function saved(page: Page): Promise<Saved | null> {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }, STORAGE_KEY);
}

async function expectNoOldButtons(page: Page): Promise<void> {
  await expect(page.getByRole('button', { name: /start journey/i })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /start exploring/i })).toHaveCount(0);
  const text = await page.evaluate(() => document.body.innerText.toUpperCase());
  expect(text).not.toContain('START EXPLORING');
}

async function noHorizontalOverflow(page: Page): Promise<void> {
  await waitForLayoutSettled(page);
  const o = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(o).toBe(false);
}

async function toClient(page: Page, canvas: string, rx: number, ry: number): Promise<Pt> {
  await waitForLayoutSettled(page);
  const box = await page.locator(canvas).boundingBox();
  if (!box) throw new Error('canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  return { x: box.x + box.width / 2 + (rx - 160) * zoom, y: box.y + box.height / 2 + (ry - 90) * zoom };
}

async function tapWorld(page: Page, canvas: string, rx: number, ry: number): Promise<void> {
  const p = await toClient(page, canvas, rx, ry);
  await page.touchscreen.tap(p.x, p.y);
}

async function expectTouchTarget(page: Page, selector: string): Promise<void> {
  await waitForLayoutSettled(page);
  const box = await page.locator(selector).first().boundingBox();
  expect(box).not.toBeNull();
  expect(box!.width).toBeGreaterThanOrEqual(44);
  expect(box!.height).toBeGreaterThanOrEqual(44);
}

async function enterRoom(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await waitForLayoutSettled(page);
  await page.getByRole('button', { name: /start adventure/i }).tap();
  await expect(page.locator('[data-start-screen]')).toHaveCount(0, { timeout: 5000 });
  await expect(page.locator(ROOM_CANVAS)).toBeVisible();
  await expect(page.locator('[data-room-viewport][data-canvas-ready="true"]')).toBeVisible({ timeout: 15000 });
}

async function walkToDoor(page: Page): Promise<void> {
  await tapWorld(page, ROOM_CANVAS, DOOR.x, DOOR.y);
  await expect(page.locator('[data-door-choice]')).toBeVisible({ timeout: 30000 });
}

test('touch flow: room, door, garden, back in, reload', async ({ page }) => {
  test.setTimeout(180000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await enterRoom(page);
  await expectNoOldButtons(page);
  await noHorizontalOverflow(page);

  // floor tap moves the boy
  const start = (await saved(page))?.position ?? { x: 160, y: 130 };
  await tapWorld(page, ROOM_CANVAS, 220, 150);
  await expect
    .poll(async () => {
      const p = (await saved(page))?.position;
      return p ? Math.hypot(p.x - start.x, p.y - start.y) : 0;
    }, { timeout: 20000 })
    .toBeGreaterThan(20);

  // object tap opens the action bar
  await tapWorld(page, ROOM_CANVAS, 270, 50);
  const bar = page.locator(`${ROOM} [data-action-bar]`);
  await expect(bar.locator('[data-action="inspect"]')).toBeVisible({ timeout: 30000 });
  await expectTouchTarget(page, `${ROOM} [data-action-bar] [data-action="inspect"]`);
  await expectNoOldButtons(page);

  // bag button: one, touch sized, opens the inventory and closes again
  const bag = page.getByRole('button', { name: 'Open inventory' });
  await expect(bag).toHaveCount(1);
  await expectTouchTarget(page, '[data-inventory-button]');
  await waitForLayoutSettled(page);
  await bag.tap();
  const pane = page.locator('[data-inventory]');
  await expect(pane).toBeVisible();
  await waitForLayoutSettled(page);
  await pane.locator('[data-action="close"]').tap();
  await expect(pane).toBeHidden();

  // door tap: boy walks there, the choice appears
  await walkToDoor(page);
  const choice = page.locator('[data-door-choice]');
  await expect(choice.locator('[data-action="look"]')).toHaveText(/look outside/i);
  await expect(choice.locator('[data-action="go"]')).toHaveText(/go outside/i);
  for (const a of ['look', 'go', 'close']) await expectTouchTarget(page, `[data-door-choice] [data-action="${a}"]`);
  await expectNoOldButtons(page);
  await noHorizontalOverflow(page);

  // close the choice, then reopen by tapping the door again
  await waitForLayoutSettled(page);
  await choice.locator('[data-action="close"]').tap();
  await expect(choice).toBeHidden();
  const before = await saved(page);
  expect(before?.screen).toBe('room');

  // LOOK OUTSIDE: garden view with a back button, boy stays in the room
  await tapWorld(page, ROOM_CANVAS, 150, 140);
  await tapWorld(page, ROOM_CANVAS, DOOR.x, DOOR.y);
  await expect(choice).toBeVisible({ timeout: 30000 });
  await waitForLayoutSettled(page);
  await choice.locator('[data-action="look"]').tap();
  const back = page.locator('[data-action="back"]');
  await expect(back).toBeVisible();
  await expect(page.locator(GARDEN)).toBeVisible();
  await expect(page.locator(GARDEN_CANVAS)).toBeVisible();
  await expectTouchTarget(page, '[data-action="back"]');
  await expect(page.getByRole('button', { name: 'Open inventory' })).toHaveCount(1);
  await expectNoOldButtons(page);
  await noHorizontalOverflow(page);
  expect((await saved(page))?.screen).toBe('room');
  await waitForLayoutSettled(page);
  await back.tap();
  await expect(page.locator(GARDEN)).toHaveCount(0);
  await expect(page.locator(ROOM)).toBeVisible();
  const afterLook = await saved(page);
  expect(afterLook?.screen).toBe('room');
  expect(afterLook?.journal).toContain('Looked out of the door');

  // GO OUTSIDE: garden at the cottage door
  await walkToDoor(page);
  await waitForLayoutSettled(page);
  await choice.locator('[data-action="go"]').tap();
  await expect(page.locator(GARDEN)).toBeVisible();
  await expect(page.locator(ROOM)).toHaveCount(0);
  await expect(page.locator(GARDEN_CANVAS)).toBeVisible();
  await expect.poll(async () => (await saved(page))?.screen).toBe('garden');
  const arrived = (await saved(page))!.position;
  expect(Math.hypot(arrived.x - GARDEN_SPAWN.x, arrived.y - GARDEN_SPAWN.y)).toBeLessThan(15);
  await expect(page.getByRole('button', { name: 'Open inventory' })).toHaveCount(1);
  await expectNoOldButtons(page);
  await noHorizontalOverflow(page);

  // garden walking by tapping
  await tapWorld(page, GARDEN_CANVAS, 165, 150);
  await expect
    .poll(async () => {
      const p = (await saved(page))?.position;
      return p ? Math.hypot(p.x - GARDEN_SPAWN.x, p.y - GARDEN_SPAWN.y) : 0;
    }, { timeout: 20000 })
    .toBeGreaterThan(30);
  // let the walk finish, then reload: same screen, same position, same bag
  let last = '';
  await expect
    .poll(async () => {
      const s = JSON.stringify((await saved(page))?.position);
      const settled = s === last;
      last = s;
      return settled;
    }, { timeout: 20000, intervals: [700] })
    .toBe(true);
  const gardenBefore = (await saved(page))!;
  await page.reload();
  // after reload the start screen comes back; entering resumes the saved screen
  await waitForLayoutSettled(page);
  await page.getByRole('button', { name: /start adventure/i }).tap();
  await expect(page.locator(GARDEN_CANVAS)).toBeVisible({ timeout: 10000 });
  await expect(page.locator(ROOM)).toHaveCount(0);
  const gardenAfter = (await saved(page))!;
  expect(gardenAfter.screen).toBe('garden');
  expect(gardenAfter.position).toEqual(gardenBefore.position);
  expect(gardenAfter.inventory).toEqual(gardenBefore.inventory);
  expect(gardenAfter.journal).toEqual(gardenBefore.journal);
  await expectNoOldButtons(page);

  // going back in: tap the cottage door
  await tapWorld(page, GARDEN_CANVAS, 165, 95);
  await expect(page.locator(ROOM)).toBeVisible({ timeout: 30000 });
  await expect(page.locator(GARDEN)).toHaveCount(0);
  await expect.poll(async () => (await saved(page))?.screen).toBe('room');
  await expect(page.getByRole('button', { name: 'Open inventory' })).toHaveCount(1);
  await expectNoOldButtons(page);

  // reload in the room keeps the room, position and bag
  await expect(page.locator('[data-room-viewport][data-canvas-ready="true"]')).toBeVisible({ timeout: 15000 });
  const roomBefore = (await saved(page))!;
  await page.reload();
  await waitForLayoutSettled(page);
  await page.getByRole('button', { name: /start adventure/i }).tap();
  await expect(page.locator(ROOM_CANVAS)).toBeVisible({ timeout: 10000 });
  await expect(page.locator(GARDEN)).toHaveCount(0);
  const roomAfter = (await saved(page))!;
  expect(roomAfter.screen).toBe('room');
  expect(roomAfter.position).toEqual(roomBefore.position);
  expect(roomAfter.inventory).toEqual(roomBefore.inventory);
  expect(roomAfter.journal).toEqual(roomBefore.journal);
  await expectNoOldButtons(page);
  await noHorizontalOverflow(page);

  expect(errors).toEqual([]);
});

test.describe('garden animations', () => {
  const KEYS = ['garden-clouds', 'garden-leaves', 'garden-washing', 'garden-hens', 'garden-shell-glow'];

  async function enterGarden(page: Page): Promise<void> {
    await page.goto('/');
    await page.evaluate((key) => {
      localStorage.setItem(
        key,
        JSON.stringify({ screen: 'garden', position: { x: 165, y: 65 }, inventory: [], journal: [], looted: [] }),
      );
    }, STORAGE_KEY);
    await page.reload();
    await waitForLayoutSettled(page);
    await page.getByRole('button', { name: /start adventure/i }).tap();
    await expect(page.locator(GARDEN_CANVAS)).toBeVisible({ timeout: 15000 });
  }

  function readSprites(page: Page) {
    return page.evaluate((keys) => {
      const games = (window as any).Phaser?.GAMES ?? [];
      const out: Record<string, { frame: string | number; playing: boolean; x: number; y: number }> = {};
      for (const g of games) {
        for (const scene of g.scene.getScenes(false)) {
          for (const o of scene.children?.list ?? []) {
            const k = o.texture?.key;
            if (keys.includes(k)) {
              out[k] = { frame: o.frame.name, playing: !!o.anims?.isPlaying, x: o.x, y: o.y };
            }
          }
        }
      }
      return out;
    }, KEYS);
  }

  test('reduced motion shows a still frame for every effect', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await enterGarden(page);
    await expect.poll(async () => Object.keys(await readSprites(page)).length).toBe(KEYS.length);
    const a = await readSprites(page);
    await page.waitForTimeout(1500);
    const b = await readSprites(page);
    for (const k of KEYS) {
      expect(a[k].playing, k).toBe(false);
      expect(b[k].frame, k).toBe(a[k].frame);
    }
  });

  test('normal motion animates and effects sit inside the garden', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await enterGarden(page);
    await expect.poll(async () => Object.keys(await readSprites(page)).length).toBe(KEYS.length);
    const s = await readSprites(page);
    for (const k of KEYS) {
      expect(s[k].playing, k).toBe(true);
      expect(s[k].x).toBeGreaterThan(0);
      expect(s[k].x).toBeLessThan(320);
      expect(s[k].y).toBeGreaterThan(0);
      expect(s[k].y).toBeLessThanOrEqual(180);
    }
  });
});

test('door walk is reliable: 10 taps with a reload between runs', async ({ page }) => {
  test.setTimeout(300000);
  await enterRoom(page);
  for (let run = 0; run < 10; run++) {
    if (run > 0) {
      await page.reload();
      await waitForLayoutSettled(page);
      await page.getByRole('button', { name: /start adventure/i }).tap();
      await expect(page.locator('[data-room-viewport][data-canvas-ready="true"]')).toBeVisible({ timeout: 15000 });
    }
    await tapWorld(page, ROOM_CANVAS, DOOR.x, DOOR.y);
    await expect(page.locator('[data-door-choice]'), `run ${run + 1}`).toBeVisible({ timeout: 15000 });
    const pos = (await saved(page))?.position;
    expect(pos, `run ${run + 1} position`).toBeTruthy();
    expect(Math.hypot(pos!.x - DOOR.x, pos!.y - DOOR.y), `run ${run + 1} reached door`).toBeLessThan(25);
    await waitForLayoutSettled(page);
    await page.locator('[data-door-choice] [data-action="close"]').tap();
    await expect(page.locator('[data-door-choice]')).toBeHidden();
  }
});

test('room works normally after LOOK OUTSIDE and BACK', async ({ page }) => {
  test.setTimeout(120000);
  await enterRoom(page);
  await walkToDoor(page);
  const before = (await saved(page))!.position;
  const choice = page.locator('[data-door-choice]');
  await waitForLayoutSettled(page);
  await choice.locator('[data-action="look"]').tap();
  await expect(page.locator(GARDEN_CANVAS)).toBeVisible();
  await waitForLayoutSettled(page);
  await page.locator('[data-action="back"]').tap();
  await expect(page.locator(GARDEN)).toHaveCount(0);

  // the room canvas is sized
  await expect(page.locator(ROOM_CANVAS)).toBeVisible();
  await waitForLayoutSettled(page);
  const box = await page.locator(ROOM_CANVAS).boundingBox();
  expect(box!.width).toBeGreaterThan(0);
  expect(box!.height).toBeGreaterThan(0);

  // the boy is where he was
  const after = (await saved(page))!.position;
  expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(2);

  // a floor tap moves him
  await tapWorld(page, ROOM_CANVAS, 80, 130);
  await expect
    .poll(async () => {
      const p = (await saved(page))!.position;
      return Math.hypot(p.x - before.x, p.y - before.y);
    }, { timeout: 15000 })
    .toBeGreaterThan(10);

  // tapping the door offers the choices again
  await tapWorld(page, ROOM_CANVAS, DOOR.x, DOOR.y);
  await expect(choice).toBeVisible({ timeout: 30000 });
  await expect(choice.locator('[data-action="look"]')).toBeVisible();
  await expect(choice.locator('[data-action="go"]')).toBeVisible();
});

test('touch phone: 5 door taps in a row each open the choice exactly once', async ({ page }) => {
  test.setTimeout(180000);
  await enterRoom(page);
  const choice = page.locator('[data-door-choice]');
  for (let tap = 1; tap <= 5; tap++) {
    await tapWorld(page, ROOM_CANVAS, DOOR.x, DOOR.y);
    await expect(choice, `tap ${tap} shows the choice`).toBeVisible({ timeout: 30000 });
    await expect(choice, `tap ${tap} shows one choice`).toHaveCount(1);
    await waitForLayoutSettled(page);
    await choice.locator('[data-action="close"]').tap();
    await expect(choice, `tap ${tap} closes`).toBeHidden();
    // the same tap must not reopen the choice later
    await page.waitForTimeout(700);
    await expect(choice, `tap ${tap} does not reopen`).toBeHidden();
  }
});

test('door choice shows 5 times, after LOOK OUTSIDE and BACK, with geometry', async ({ page }) => {
  test.setTimeout(240000);
  await enterRoom(page);
  const choice = page.locator('[data-door-choice]');
  const vp = page.viewportSize()!;

  async function expectChoiceGeometry(label: string): Promise<void> {
    await expect(choice, label).toBeVisible({ timeout: 30000 });
    await expect(choice, `${label} single`).toHaveCount(1);
    await waitForLayoutSettled(page);
    const boxes: { x: number; y: number; width: number; height: number }[] = [];
    for (const a of ['look', 'go', 'close']) {
      const btn = choice.locator(`[data-action="${a}"]`);
      await expect(btn, `${label} ${a}`).toBeVisible();
      const b = await btn.boundingBox();
      expect(b, `${label} ${a} box`).not.toBeNull();
      expect(b!.width, `${label} ${a} width`).toBeGreaterThanOrEqual(44);
      expect(b!.height, `${label} ${a} height`).toBeGreaterThanOrEqual(44);
      expect(b!.x).toBeGreaterThanOrEqual(0);
      expect(b!.y).toBeGreaterThanOrEqual(0);
      expect(b!.x + b!.width).toBeLessThanOrEqual(vp.width);
      expect(b!.y + b!.height).toBeLessThanOrEqual(vp.height);
      boxes.push(b!);
    }
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], c = boxes[j];
        const overlap = a.x < c.x + c.width && c.x < a.x + a.width && a.y < c.y + c.height && c.y < a.y + a.height;
        expect(overlap, `${label} buttons ${i}/${j} overlap`).toBe(false);
      }
    }
    await expect(choice.locator('[data-action="look"]')).toHaveText(/look outside/i);
    await expect(choice.locator('[data-action="go"]')).toHaveText(/go outside/i);
  }

  await tapWorld(page, ROOM_CANVAS, DOOR.x, DOOR.y);
  await expectChoiceGeometry('before look');
  await waitForLayoutSettled(page);
  await choice.locator('[data-action="look"]').tap();
  await expect(page.locator(GARDEN_CANVAS)).toBeVisible();
  await waitForLayoutSettled(page);
  await page.locator('[data-action="back"]').tap();
  await expect(page.locator(GARDEN)).toHaveCount(0);
  await expect(page.locator(ROOM_CANVAS)).toBeVisible();
  await expect(choice).toBeHidden();


  for (let tap = 1; tap <= 5; tap++) {
    await tapWorld(page, ROOM_CANVAS, DOOR.x, DOOR.y);
    await expectChoiceGeometry(`tap ${tap} after BACK`);
    await expect(choice, `tap ${tap} visible`).toBeVisible();
    await waitForLayoutSettled(page);
    await choice.locator('[data-action="close"]').tap();
    await expect(choice, `tap ${tap} hidden after close`).toBeHidden();
  }
});

test('touch tap on the door: choice shows and the boy stops in front of the door, not on it', async ({ page }) => {
  test.setTimeout(120000);
  const DOOR_TARGET_ROW = 175;
  await enterRoom(page);
  await tapWorld(page, ROOM_CANVAS, DOOR.x, DOOR.y);
  await expect(page.locator('[data-door-choice]')).toBeVisible({ timeout: 30000 });
  await expect
    .poll(async () => (await saved(page))?.position.y ?? 0, { timeout: 15000 })
    .toBeGreaterThanOrEqual(DOOR_TARGET_ROW);
  const pos = (await saved(page))!.position;
  // the door prop sits at DOOR (its row is above the target row): the boy is below it
  expect(pos.y).toBeGreaterThan(DOOR.y);
  expect(pos.y).toBeGreaterThanOrEqual(DOOR_TARGET_ROW);
});
