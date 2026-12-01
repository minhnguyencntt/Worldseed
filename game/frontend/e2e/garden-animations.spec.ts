import { test, expect, type Page } from '@playwright/test';

// Garden at 390x844: after two seconds the hens' frame changes under normal motion and stays
// at frame 0 under reduced motion; washing, glow, hens and leaves sit on the art and hold still
// under reduced motion. Screenshots go to .devion-shots/ (never committed).
const STORAGE_KEY = 'worldseed.gameState.v1';
const GARDEN_CANVAS = '[data-garden-screen] [data-region="viewport"] canvas';
const ART = { width: 320, height: 180 };
const KEYS = ['garden-washing', 'garden-shell-glow', 'garden-hens', 'garden-leaves'] as const;
type Key = (typeof KEYS)[number];

// Where each effect belongs on the 320x180 garden art.
const AREAS: Record<Key, { x: number; y: number; width: number; height: number }> = {
  'garden-washing': { x: 62, y: 84, width: 70, height: 34 },
  'garden-shell-glow': { x: 172, y: 104, width: 36, height: 38 },
  'garden-hens': { x: 100, y: 104, width: 40, height: 34 },
  'garden-leaves': { x: 225, y: 10, width: 85, height: 80 },
};

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

type Sprite = { frame: string | number; playing: boolean; x: number; y: number; w: number; h: number; ox: number; oy: number };

async function enterGarden(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate((key) => {
    localStorage.setItem(
      key,
      JSON.stringify({ screen: 'garden', position: { x: 165, y: 105 }, inventory: [], journal: [], looted: [] }),
    );
  }, STORAGE_KEY);
  await page.reload();
  await page.getByRole('button', { name: /start adventure/i }).tap();
  await expect(page.locator(GARDEN_CANVAS)).toBeVisible({ timeout: 15000 });
  await expect
    .poll(async () => Object.keys(await readSprites(page)).length, { timeout: 15000 })
    .toBe(KEYS.length);
}

function readSprites(page: Page): Promise<Record<string, Sprite>> {
  return page.evaluate((keys) => {
    const games = (window as any).Phaser?.GAMES ?? [];
    const out: Record<string, any> = {};
    for (const g of games) {
      for (const scene of g.scene.getScenes(false)) {
        for (const o of scene.children?.list ?? []) {
          const k = o.texture?.key;
          if (keys.includes(k)) {
            out[k] = {
              frame: o.frame.name,
              playing: !!o.anims?.isPlaying,
              x: o.x,
              y: o.y,
              w: o.displayWidth,
              h: o.displayHeight,
              ox: o.originX,
              oy: o.originY,
            };
          }
        }
      }
    }
    return out;
  }, [...KEYS]);
}

function rect(s: Sprite) {
  const left = s.x - s.w * s.ox;
  const top = s.y - s.h * s.oy;
  return { left, top, right: left + s.w, bottom: top + s.h };
}

function expectOnArt(s: Sprite, key: Key): void {
  const r = rect(s);
  // inside the 320x180 art
  expect(r.left, `${key} left`).toBeGreaterThanOrEqual(0);
  expect(r.top, `${key} top`).toBeGreaterThanOrEqual(0);
  expect(r.right, `${key} right`).toBeLessThanOrEqual(ART.width);
  expect(r.bottom, `${key} bottom`).toBeLessThanOrEqual(ART.height);
  // anchored (bottom-centre) inside its named part of the art
  const a = AREAS[key];
  const cx = (r.left + r.right) / 2;
  expect(cx, `${key} anchor x`).toBeGreaterThanOrEqual(a.x);
  expect(cx, `${key} anchor x`).toBeLessThanOrEqual(a.x + a.width);
  expect(r.bottom, `${key} anchor y`).toBeGreaterThanOrEqual(a.y);
  expect(r.bottom, `${key} anchor y`).toBeLessThanOrEqual(a.y + a.height);
}

async function expectCanvasHoldsArt(page: Page): Promise<void> {
  const box = await page.locator(GARDEN_CANVAS).boundingBox();
  expect(box).not.toBeNull();
  expect(box!.width).toBeGreaterThan(0);
  expect(box!.height).toBeGreaterThan(0);
  const vp = page.viewportSize()!;
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(vp.width + 0.5);
}

test('normal motion: hens change frame after two seconds and effects sit on the art', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await enterGarden(page);
  await expectCanvasHoldsArt(page);

  const start = await readSprites(page);
  const frames = new Set<string | number>([start['garden-hens'].frame]);
  const deadline = Date.now() + 2000;
  while (Date.now() < deadline) {
    await page.waitForTimeout(100);
    frames.add((await readSprites(page))['garden-hens'].frame);
  }
  await page.waitForTimeout(100);
  const after = await readSprites(page);
  frames.add(after['garden-hens'].frame);

  expect(frames.size, 'hens show more than one frame in two seconds').toBeGreaterThan(1);
  for (const k of KEYS) {
    expect(after[k].playing, `${k} playing`).toBe(true);
    expectOnArt(after[k], k);
    // animating in place: the sprite does not drift
    expect(after[k].x, `${k} x`).toBe(start[k].x);
    expect(after[k].y, `${k} y`).toBe(start[k].y);
  }

  await page.screenshot({ path: '../../.devion-shots/garden-animations-normal.png' });
});

test('reduced motion: hens stay at frame 0 and everything holds still on the art', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enterGarden(page);
  await expectCanvasHoldsArt(page);

  const start = await readSprites(page);
  await page.waitForTimeout(2000);
  const after = await readSprites(page);

  expect(Number(after['garden-hens'].frame)).toBe(0);
  for (const k of KEYS) {
    expect(Number(start[k].frame), `${k} start frame`).toBe(0);
    expect(Number(after[k].frame), `${k} frame`).toBe(0);
    expect(after[k].playing, `${k} playing`).toBe(false);
    expect(after[k].x, `${k} x`).toBe(start[k].x);
    expect(after[k].y, `${k} y`).toBe(start[k].y);
    expectOnArt(after[k], k);
  }

  await page.screenshot({ path: '../../.devion-shots/garden-animations-reduced.png' });
});
