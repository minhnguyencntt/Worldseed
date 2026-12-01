import { test, expect } from '@playwright/test';
import { boysRoom } from '../src/room/rooms/boysRoom';

// The composed room screen after START ADVENTURE: every part is present and drawn.
const ROOM = '[data-room-screen]';
const FURNITURE_KEYS = ['shelves', 'map', 'wardrobe', 'bed', 'table', 'backpack', 'door'];
const OBJECT_IDS = ['bookshelf', 'window', 'wardrobe', 'bed', 'pillow', 'table', 'map', 'door', 'backpack'];

interface SpriteInfo {
  key: string;
  visible: boolean;
  alpha: number;
  frame: number;
  w: number;
  h: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

test.describe('composed room screen', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('every part of the room screen is present and drawn', async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });

    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.getByRole('button', { name: /start adventure/i }).click();
    const room = page.locator(ROOM);
    await expect(room).toBeVisible();

    // HUD: signboard, subtitle
    await expect(room.getByRole('heading', { name: /journey log/i })).toBeVisible();
    await expect(room.getByText(/^day 0 • the departure$/i)).toBeVisible();

    // dialogue panel with portrait (loaded and drawn) and one START JOURNEY button
    const dialogue = room.locator('[data-region="dialogue"]');
    await expect(dialogue).toBeVisible();
    const portrait = dialogue.locator('[data-dialogue-portrait]');
    await expect(portrait).toBeVisible();
    await expect
      .poll(() => portrait.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0))
      .toBe(true);
    const pBox = await portrait.boundingBox();
    expect(pBox!.width).toBeGreaterThan(0);
    expect(pBox!.height).toBeGreaterThan(0);
    await expect(dialogue.locator('[data-dialogue-text]')).toBeVisible();
    await expect(page.getByRole('button', { name: /start journey/i })).toHaveCount(1);
    await expect(page.getByRole('button', { name: /start journey/i })).toBeVisible();

    // Phaser canvas
    await expect(room.locator('[data-region="viewport"] canvas')).toBeVisible();

    // scene sprites
    await expect
      .poll(
        async () => (await readSprites(page)).map((s) => s.key).includes('boy-idle'),
        { timeout: 15000 },
      )
      .toBe(true);
    await expect
      .poll(async () => {
        const keys = (await readSprites(page)).map((s) => s.key);
        return ['room-shell', 'bird', 'shell-glow', ...FURNITURE_KEYS].every((k) => keys.includes(k));
      }, { timeout: 15000 })
      .toBe(true);
    const sprites = await readSprites(page);
    const wanted = ['room-shell', ...FURNITURE_KEYS, 'bird', 'shell-glow', 'boy-idle'];
    const byKey = new Map<string, SpriteInfo>();
    for (const key of wanted) {
      const list = sprites.filter((s) => s.key === key);
      expect(list.length, `sprite ${key} present exactly once`).toBe(1);
      const s = list[0];
      expect(s.visible, `${key} visible`).toBe(true);
      expect(s.alpha, `${key} alpha`).toBeGreaterThan(0);
      expect(s.w, `${key} width`).toBeGreaterThan(0);
      expect(s.h, `${key} height`).toBeGreaterThan(0);
      byKey.set(key, s);
    }

    // every sprite is placed in the drawn room: its centre lies inside the room shell's bounds
    // and it extends no more than a quarter of its own size past any edge. (The shelves art
    // overhangs the top wall by ~10px, so full containment would be wrong.)
    const shell = byKey.get('room-shell')!;
    for (const key of wanted) {
      const s = byKey.get(key)!;
      const cx = (s.left + s.right) / 2;
      const cy = (s.top + s.bottom) / 2;
      expect(cx, `${key} centre x inside room`).toBeGreaterThan(shell.left);
      expect(cx, `${key} centre x inside room`).toBeLessThan(shell.right);
      expect(cy, `${key} centre y inside room`).toBeGreaterThan(shell.top);
      expect(cy, `${key} centre y inside room`).toBeLessThan(shell.bottom);
      const slackX = s.w / 4 + 1;
      const slackY = s.h / 4 + 1;
      expect(s.left, `${key} left inside room`).toBeGreaterThanOrEqual(shell.left - slackX);
      expect(s.top, `${key} top inside room`).toBeGreaterThanOrEqual(shell.top - slackY);
      expect(s.right, `${key} right inside room`).toBeLessThanOrEqual(shell.right + slackX);
      expect(s.bottom, `${key} bottom inside room`).toBeLessThanOrEqual(shell.bottom + slackY);
    }

    // nine room objects: the data lists nine, and each is drawn by a visible scene sprite
    expect(boysRoom.objects.map((o) => o.id).sort()).toEqual([...OBJECT_IDS].sort());
    expect(boysRoom.objects).toHaveLength(9);
    const DRAWN_BY: Record<string, string> = {
      bookshelf: 'shelves',
      window: 'room-shell',
      wardrobe: 'wardrobe',
      bed: 'bed',
      pillow: 'bed',
      table: 'table',
      map: 'map',
      door: 'door',
      backpack: 'backpack',
    };
    for (const id of OBJECT_IDS) {
      const s = byKey.get(DRAWN_BY[id])!;
      expect(s.visible && s.alpha > 0 && s.w > 0 && s.h > 0, `object ${id} drawn by ${DRAWN_BY[id]}`).toBe(true);
    }

    // the canvas rendered: main.ts sets data-canvas-ready on the viewport after the first drawn frame
    await expect(room.locator('[data-room-viewport]')).toHaveAttribute('data-canvas-ready', 'true');

    // and it really painted something (not blank): analyse an element screenshot
    const png = await room.locator('[data-region="viewport"] canvas').screenshot();
    const painted = await page.evaluate(async (b64: string) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const t = document.createElement('canvas');
      t.width = img.naturalWidth;
      t.height = img.naturalHeight;
      const ctx = t.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, t.width, t.height).data;
      const seen = new Set<number>();
      for (let i = 0; i < d.length; i += 4) seen.add(((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3));
      return seen.size;
    }, png.toString('base64'));
    expect(painted).toBeGreaterThan(30);

    // the page does not scroll
    const scroll = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      sh: document.documentElement.scrollHeight,
      iw: window.innerWidth,
      ih: window.innerHeight,
    }));
    expect(scroll.sw).toBeLessThanOrEqual(scroll.iw);
    expect(scroll.sh).toBeLessThanOrEqual(scroll.ih);

    const shot = testInfo.outputPath('room-composed-390x844.png');
    await page.screenshot({ path: shot });
    await testInfo.attach('room-composed-390x844', { path: shot, contentType: 'image/png' });

    expect(errors).toEqual([]);
  });
});

async function readSprites(page: import('@playwright/test').Page): Promise<SpriteInfo[]> {
  return page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const games: any[] = (window as any).Phaser?.GAMES ?? [];
    const out: SpriteInfo[] = [];
    for (const game of games) {
      for (const scene of game.scene.getScenes(false)) {
        for (const o of scene.children?.list ?? []) {
          const key = o.texture?.key;
          if (!key || key === '__DEFAULT') continue;
          const b = o.getBounds();
          out.push({
            key,
            visible: Boolean(o.visible),
            alpha: o.alpha,
            frame: Number(o.frame?.name ?? 0),
            w: b.width,
            h: b.height,
            left: b.left,
            top: b.top,
            right: b.right,
            bottom: b.bottom,
          });
        }
      }
    }
    return out;
  });
}
