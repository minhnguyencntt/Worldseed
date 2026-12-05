import { test, expect, type Page } from '@playwright/test';
import { boysRoom } from '../src/room/rooms/boysRoom';
import { waitForLayoutSettled } from './settle';

// The flower pot by the window, on a 320x568 phone with real touch: a tap on the pot while the boy holds the seed
// walks him over, plants it and shows a sprout in the pot, and the sprout is still there after a reload. A seed
// planted in the garden leaves the pot empty. The window still opens with a tap. Under reduced motion the sprout is
// a still frame.
const STORAGE_KEY = 'worldseed.gameState.v1';
const ROOM = '[data-room-screen]';
const CANVAS = `${ROOM} [data-region="viewport"] canvas`;
const BAR = `${ROOM} [data-action-bar]`;
const POT = boysRoom.objects.find((o) => o.id === 'pot')!;
const WINDOW = boysRoom.objects.find((o) => o.id === 'window')!;
const SPAWN = { x: 160, y: 130 };
const SEED = { id: 'seed', name: 'Seed', description: 'A seed for the soil patch.', icon: 'seed' };
const PLANTED_LINE = /seed.*flower pot/i;

type Pt = { x: number; y: number };

interface SavedGame {
  pot: string;
  patch: string;
  position: Pt;
  inventory: { id: string }[];
  journal: string[];
}

interface PotSprite {
  key: string;
  visible: boolean;
  playing: boolean;
}

/** A started game in the room, with every field the loader needs. */
function savedGame(overrides: Partial<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    version: 2,
    started: true,
    screen: 'room',
    position: SPAWN,
    facing: 'down',
    doorUnlocked: false,
    dialogueLine: '',
    looted: [],
    lookedUnder: [],
    opened: [],
    inventory: [SEED],
    purse: 0,
    journal: [],
    patch: 'empty',
    pot: 'empty',
    backpackOpened: true,
    ...overrides,
  };
}

async function enterWith(page: Page, save: Record<string, unknown>): Promise<void> {
  await page.goto('/');
  await page.evaluate(
    ({ key, save }) => {
      localStorage.clear();
      localStorage.setItem(key, JSON.stringify(save));
    },
    { key: STORAGE_KEY, save },
  );
  await page.reload();
  await waitForLayoutSettled(page);
  // A started save resumes in the room: no start screen, so START ADVENTURE is never clicked here.
  await expect(page.locator('[data-start-screen]')).toHaveCount(0, { timeout: 5000 });
  await expect(page.locator('[data-room-viewport][data-canvas-ready="true"]')).toBeVisible({ timeout: 15000 });
  await waitForLayoutSettled(page);
}

async function reloadRoom(page: Page): Promise<void> {
  await page.reload();
  await waitForLayoutSettled(page);
  await expect(page.locator('[data-room-viewport][data-canvas-ready="true"]')).toBeVisible({ timeout: 15000 });
  await waitForLayoutSettled(page);
}

async function saved(page: Page): Promise<SavedGame | null> {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }, STORAGE_KEY);
}

/** Screen point of a room point (320x180 art) on the room canvas, as the game lays it out. */
async function artPoint(page: Page, rx: number, ry: number, dx = 0, dy = 0): Promise<Pt> {
  await waitForLayoutSettled(page);
  const box = await page.locator(CANVAS).boundingBox();
  if (!box) throw new Error('room canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  return { x: box.x + box.width / 2 + (rx - 160) * zoom + dx, y: box.y + box.height / 2 + (ry - 90) * zoom + dy };
}

async function tapRoom(page: Page, rx: number, ry: number, dx = 0, dy = 0): Promise<void> {
  const p = await artPoint(page, rx, ry, dx, dy);
  await page.touchscreen.tap(p.x, p.y);
}

/** The room's pot image and sprout sprites, as the Phaser scene draws them. */
async function potSprites(page: Page): Promise<PotSprite[]> {
  return page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const games: any[] = (window as any).Phaser?.GAMES ?? [];
    const out: { key: string; visible: boolean; playing: boolean }[] = [];
    for (const game of games) {
      for (const scene of game.scene.getScenes(false)) {
        if (scene.sys?.settings?.key !== 'room') continue;
        for (const o of scene.children?.list ?? []) {
          const key = o.texture?.key;
          if (key !== 'pot-sprout' && key !== 'flower-pot') continue;
          out.push({ key, visible: Boolean(o.visible), playing: Boolean(o.anims?.isPlaying) });
        }
      }
    }
    return out;
  });
}

const sproutShown = async (page: Page) => (await potSprites(page)).some((s) => s.key === 'pot-sprout' && s.visible);

test.describe('flower pot, phone touch 320x568', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });

  test('a tap on the pot with the seed walks the boy over, plants it, and the sprout stays after a reload', async ({
    page,
  }) => {
    test.setTimeout(120000);
    await enterWith(page, savedGame());
    await expect.poll(() => sproutShown(page), { timeout: 15000 }).toBe(false);

    await tapRoom(page, POT.position.x, POT.position.y);

    await expect.poll(async () => (await saved(page))?.pot, { timeout: 30000 }).toBe('planted');
    const after = (await saved(page))!;
    expect(after.inventory.map((i) => i.id)).not.toContain('seed');
    expect(after.journal.some((line) => PLANTED_LINE.test(line))).toBe(true);
    // The boy stood beside the pot when he planted it: within three cells of it.
    expect(Math.hypot(after.position.x - POT.position.x, after.position.y - POT.position.y)).toBeLessThanOrEqual(30);
    await expect.poll(() => sproutShown(page), { timeout: 15000 }).toBe(true);
    await expect.poll(async () => (await potSprites(page)).some((s) => s.key === 'pot-sprout' && s.playing)).toBe(true);

    await reloadRoom(page);
    await expect.poll(() => sproutShown(page), { timeout: 15000 }).toBe(true);
    expect((await saved(page))!.pot).toBe('planted');
  });

  test('the pot touch area reaches the pot 22 CSS px from its centre, the 44 px target', async ({ page }) => {
    test.setTimeout(120000);
    await enterWith(page, savedGame());
    await tapRoom(page, POT.position.x, POT.position.y, -22, -22);
    await expect.poll(async () => (await saved(page))?.pot, { timeout: 30000 }).toBe('planted');
  });

  test('a seed planted in the garden leaves the pot empty', async ({ page }) => {
    test.setTimeout(90000);
    await enterWith(page, savedGame({ patch: 'planted', inventory: [], pot: 'empty' }));
    await expect.poll(() => potSprites(page), { timeout: 15000 }).toContainEqual(
      expect.objectContaining({ key: 'flower-pot', visible: true }),
    );
    expect(await sproutShown(page)).toBe(false);
  });

  test('the window still opens with a tap', async ({ page }) => {
    test.setTimeout(90000);
    await enterWith(page, savedGame({ inventory: [] }));
    await tapRoom(page, WINDOW.position.x, WINDOW.position.y);
    await expect(page.locator(`${BAR} [data-action="open"]`)).toBeVisible({ timeout: 30000 });
  });
});

test.describe('flower pot under reduced motion', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });

  test('a planted pot shows its sprout as a still frame', async ({ page }) => {
    test.setTimeout(90000);
    await enterWith(page, savedGame({ pot: 'planted', inventory: [] }));
    await expect.poll(() => sproutShown(page), { timeout: 15000 }).toBe(true);
    expect((await potSprites(page)).some((s) => s.key === 'pot-sprout' && s.playing)).toBe(false);
  });
});
