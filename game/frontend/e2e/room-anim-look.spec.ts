import { test, expect, type Page } from '@playwright/test';

// The bird (window sill) and the Game Shell glow must visibly animate on the room canvas,
// the shell must show green or cyan light, and both must stay still under reduced motion.
// Regions are located from the Phaser sprites' bounds, so no viewport-specific numbers are used.
const ROOM = '[data-room-screen]';
const START = '[data-start-screen]';
const CAPTURES = 5;
const GAP_MS = 500;

interface Capture {
  bird: string;
  glow: string;
  glowGreenCyan: number;
}

async function openRoom(page: Page) {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator(START)).toBeVisible();
  await page.getByRole('button', { name: /start adventure/i }).click();
  await expect(page.locator(ROOM)).toBeVisible();
  await expect(page.locator(`${ROOM} [data-region="viewport"] canvas`)).toBeVisible();
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const games: any[] = (window as any).Phaser?.GAMES ?? [];
          let found = 0;
          for (const g of games)
            for (const s of g.scene.getScenes(false))
              for (const o of s.children?.list ?? []) if (o.texture?.key === 'bird' || o.texture?.key === 'shell-glow') found++;
          return found;
        }),
      { timeout: 15000, message: 'bird and shell-glow sprites exist' },
    )
    .toBeGreaterThanOrEqual(2);
  // Sprites exist before the first frames are drawn: wait until the room game has rendered a few
  // frames and all scene loading has settled, so the first capture is not a half-drawn canvas.
  const startFrame = await page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const games: any[] = (window as any).Phaser?.GAMES ?? [];
    return Math.max(0, ...games.map((g) => g.loop?.frame ?? 0));
  });
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const games: any[] = (window as any).Phaser?.GAMES ?? [];
          return Math.max(0, ...games.map((g) => g.loop?.frame ?? 0));
        }),
      { timeout: 5000, message: 'room game renders frames' },
    )
    .toBeGreaterThan(startFrame + 5);
  await page.waitForTimeout(300);
}

/** Read the pixels of the bird (window sill) and shell-glow regions straight from the room canvas. */
async function capture(page: Page): Promise<Capture> {
  return page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const games: any[] = (window as any).Phaser?.GAMES ?? [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sprites: Record<string, any> = {};
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let game: any = null;
    for (const g of games)
      for (const s of g.scene.getScenes(false))
        for (const o of s.children?.list ?? []) {
          if (o.texture?.key === 'bird' || o.texture?.key === 'shell-glow') {
            sprites[o.texture.key] = o;
            game = g;
          }
        }
    if (!game || !sprites['bird'] || !sprites['shell-glow']) throw new Error('bird or shell-glow sprite is missing from the room scene');
    const canvas: HTMLCanvasElement = game.canvas;
    const cam = game.scene.getScenes(false)[0].cameras.main;
    const sx = canvas.width / game.scale.width;
    const sy = canvas.height / game.scale.height;
    const read = (sprite: any) => {
      const b = sprite.getBounds();
      const x = Math.max(0, Math.floor((b.x - cam.worldView.x) * cam.zoom * sx));
      const y = Math.max(0, Math.floor((b.y - cam.worldView.y) * cam.zoom * sy));
      const w = Math.min(canvas.width - x, Math.ceil(b.width * cam.zoom * sx));
      const h = Math.min(canvas.height - y, Math.ceil(b.height * cam.zoom * sy));
      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const ctx = off.getContext('2d')!;
      ctx.drawImage(canvas, x, y, w, h, 0, 0, w, h);
      return ctx.getImageData(0, 0, w, h).data;
    };
    const hash = (d: Uint8ClampedArray) => {
      let s = `${d.length}:`;
      let h = 2166136261;
      for (let i = 0; i < d.length; i++) {
        h ^= d[i];
        h = Math.imul(h, 16777619);
      }
      return s + (h >>> 0);
    };
    const birdPx = read(sprites['bird']);
    const glowPx = read(sprites['shell-glow']);
    let green = 0;
    for (let i = 0; i < glowPx.length; i += 4) {
      const r = glowPx[i], g = glowPx[i + 1], b = glowPx[i + 2], a = glowPx[i + 3];
      // Green or cyan-emerald light: green clearly above red, blue not far below green.
      // Dim glow frames blend with the table, so the thresholds are modest.
      if (a > 200 && g > 80 && g > r + 20 && b >= r) green++;
    }
    return { bird: hash(birdPx), glow: hash(glowPx), glowGreenCyan: green };
  });
}

async function captureSeries(page: Page): Promise<Capture[]> {
  const out: Capture[] = [];
  for (let i = 0; i < CAPTURES; i++) {
    out.push(await capture(page));
    if (i < CAPTURES - 1) await page.waitForTimeout(GAP_MS);
  }
  return out;
}

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 1366, height: 768 },
];

for (const vp of VIEWPORTS) {
  test.describe(`room animation look at ${vp.width}x${vp.height}`, () => {
    test.use({ viewport: vp });

    test('bird and Game Shell glow change over time and the shell shows green or cyan', async ({ page }) => {
      await openRoom(page);
      const shots = await captureSeries(page);
      expect(new Set(shots.map((s) => s.bird)).size, 'bird region differs between captures').toBeGreaterThan(1);
      expect(new Set(shots.map((s) => s.glow)).size, 'Game Shell glow region differs between captures').toBeGreaterThan(1);
      expect(Math.max(...shots.map((s) => s.glowGreenCyan)), 'shell region has green or cyan pixels').toBeGreaterThan(0);
    });

    test.describe('reduced motion', () => {
      test.use({ reducedMotion: 'reduce' });

      test('bird and glow captures are identical', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await openRoom(page);
        // The sprites themselves must not be playing; this separates an app defect from a
        // canvas that is still settling after layout/resize.
        const playing = await page.evaluate(() => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const games: any[] = (window as any).Phaser?.GAMES ?? [];
          const out: boolean[] = [];
          for (const g of games)
            for (const s of g.scene.getScenes(false))
              for (const o of s.children?.list ?? [])
                if (o.texture?.key === 'bird' || o.texture?.key === 'shell-glow') out.push(!!o.anims?.isPlaying);
          return out;
        });
        expect(playing.length, 'bird and shell-glow sprites exist').toBeGreaterThanOrEqual(2);
        expect(playing.some(Boolean), 'bird/glow animations are not playing under reduced motion').toBe(false);
        // Let layout settle: wait until two reads 150 ms apart agree before the real series starts.
        await expect
          .poll(
            async () => {
              const a = await capture(page);
              await page.waitForTimeout(150);
              const b = await capture(page);
              return a.bird === b.bird && a.glow === b.glow;
            },
            { timeout: 5000, message: 'canvas settles under reduced motion' },
          )
          .toBe(true);
        const shots = await captureSeries(page);
        expect(new Set(shots.map((s) => s.bird)).size, 'bird region is still').toBe(1);
        expect(new Set(shots.map((s) => s.glow)).size, 'glow region is still').toBe(1);
      });
    });
  });
}
