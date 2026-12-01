import { test, expect, type Page } from '@playwright/test';
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SHOTS_DIR = path.join(__dirname, 'screenshots');

// The bird must sit on the window sill and the Game Shell glow on the Game Shell (table).
// Positions are read from the running Phaser scene (room pixels, 320x180), not from screenshots.
const ROOM = '[data-room-screen]';
const START = '[data-start-screen]';

// Window object area in the room-shell art (arched window, sill at its foot) in room pixels.
const WINDOW_AREA = { x: 120, y: 22, width: 75, height: 64 };
// The sill is the stone ledge at the foot of the window.
const SILL_BAND = { top: 76, bottom: 88 };

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
interface Geometry {
  bird: { x: number; y: number; bounds: Box } | null;
  glow: { x: number; y: number; bounds: Box } | null;
  table: Box | null;
}

async function readGeometry(page: Page): Promise<Geometry> {
  return page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const P = (window as any).Phaser;
    const games: any[] = P?.GAMES ?? [];
    const out: Geometry = { bird: null, glow: null, table: null };
    const box = (o: any): Box => {
      const b = o.getBounds();
      return { x: b.x, y: b.y, width: b.width, height: b.height };
    };
    for (const game of games) {
      for (const scene of game.scene.getScenes(false)) {
        for (const o of scene.children?.list ?? []) {
          const key = o.texture?.key;
          if (key === 'bird') out.bird = { x: o.x, y: o.y, bounds: box(o) };
          else if (key === 'shell-glow') out.glow = { x: o.x, y: o.y, bounds: box(o) };
          else if (key === 'table') out.table = box(o);
        }
      }
    }
    return out;
  });
}

const inside = (px: number, py: number, r: Box) =>
  px >= r.x && px <= r.x + r.width && py >= r.y && py <= r.y + r.height;

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 320, height: 568 },
  { width: 375, height: 667 },
  { width: 430, height: 932 },
  { width: 768, height: 1024 },
  { width: 844, height: 390 },
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
];

for (const vp of VIEWPORTS) {
  test.describe(`bird and glow position at ${vp.width}x${vp.height}`, () => {
    test.use({ viewport: vp });

    test('bird sits on the window sill, glow on the Game Shell, no console errors', async ({ page }, testInfo) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(`console: ${m.text()}`);
      });

      await page.goto('/');
      await page.evaluate(() => localStorage.clear());
      await page.reload();
      await expect(page.locator(START)).toBeVisible();
      await page.getByRole('button', { name: /start adventure/i }).click();
      await expect(page.locator(ROOM)).toBeVisible();
      await expect(page.locator(`${ROOM} [data-region="viewport"] canvas`)).toBeVisible();

      await expect
        .poll(async () => {
          const g = await readGeometry(page);
          return Boolean(g.bird && g.glow && g.table);
        }, { timeout: 15000, message: 'bird, glow and table are readable from the Phaser scene' })
        .toBe(true);

      const g = await readGeometry(page);
      const bird = g.bird!;
      const glow = g.glow!;
      const table = g.table!;

      // bird: its foot point is on the sill, inside the window area, and its body is over the window
      expect(inside(bird.x, bird.y, WINDOW_AREA), `bird anchor ${bird.x},${bird.y} inside window`).toBe(true);
      expect(bird.y, 'bird foot on the sill band').toBeGreaterThanOrEqual(SILL_BAND.top);
      expect(bird.y, 'bird foot on the sill band').toBeLessThanOrEqual(SILL_BAND.bottom);
      const birdCentre = { x: bird.bounds.x + bird.bounds.width / 2, y: bird.bounds.y + bird.bounds.height / 2 };
      expect(inside(birdCentre.x, birdCentre.y, WINDOW_AREA), 'bird body centre inside window').toBe(true);

      // glow: inside the table's area
      expect(inside(glow.x, glow.y, table), `glow anchor ${glow.x},${glow.y} inside table`).toBe(true);
      const glowCentre = { x: glow.bounds.x + glow.bounds.width / 2, y: glow.bounds.y + glow.bounds.height / 2 };
      expect(inside(glowCentre.x, glowCentre.y, table), 'glow centre inside table').toBe(true);

      // review screenshot kept with the team's other review screenshots
      mkdirSync(SHOTS_DIR, { recursive: true });
      const shot = path.join(SHOTS_DIR, `anim-position-${vp.width}x${vp.height}.png`);
      rmSync(shot, { force: true });
      await page.screenshot({ path: shot });
      expect(existsSync(shot), `screenshot saved at ${shot}`).toBe(true);
      expect(statSync(shot).size, 'screenshot is not empty').toBeGreaterThan(1000);
      await testInfo.attach(`room-anim-position-${vp.width}x${vp.height}`, { path: shot, contentType: 'image/png' });

      expect(errors).toEqual([]);
    });
  });
}
