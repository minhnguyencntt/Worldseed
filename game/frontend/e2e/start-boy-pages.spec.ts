import { test, expect } from '@playwright/test';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// The start screen as GitHub Pages serves it: a production build with the /Worldseed/ base path
// (see .github/workflows/pages.yml). The build goes to a temporary folder and is served by vite preview.
const FRONTEND = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BASE = '/Worldseed/';
const PORT = 5181;
const ORIGIN = `http://localhost:${PORT}`;
const PAGE_URL = `${ORIGIN}${BASE}`;

// The four viewports the start-boy sprite must be checked at.
const SIZES = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 568, height: 320 },
  { width: 1366, height: 768 },
];

// The sprite sheet: four 48x88 frames in one 192x88 row.
const FRAME_W = 48;
const FRAME_H = 88;
const SHEET_W = 192;
const SHEET_H = 88;

let outDir = '';
let server: ChildProcess | undefined;

async function waitForUrl(url: string, ms: number): Promise<void> {
  const end = Date.now() + ms;
  for (;;) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    if (Date.now() > end) throw new Error(`no server answered at ${url}`);
    await new Promise((r) => setTimeout(r, 250));
  }
}

test.beforeAll(async () => {
  test.setTimeout(240_000);
  outDir = mkdtempSync(join(tmpdir(), 'worldseed-pages-'));
  execFileSync('npx', ['vite', 'build', `--base=${BASE}`, '--outDir', outDir, '--emptyOutDir'], {
    cwd: FRONTEND,
    stdio: 'pipe',
    timeout: 200_000,
  });
  server = spawn(
    'npx',
    ['vite', 'preview', `--base=${BASE}`, '--outDir', outDir, '--port', String(PORT), '--strictPort'],
    { cwd: FRONTEND, stdio: 'ignore', detached: true },
  );
  await waitForUrl(PAGE_URL, 60_000);
});

test.afterAll(() => {
  if (server?.pid) {
    try {
      process.kill(-server.pid, 'SIGTERM');
    } catch {
      // already gone
    }
  }
  if (outDir) rmSync(outDir, { recursive: true, force: true });
});

type Box = { x: number; y: number; width: number; height: number; right: number; bottom: number };

type BoyReport = {
  count: number;
  url: string;
  rendering: string;
  rect: Box;
  hero: Box;
  scene: Box;
  regions: Record<string, Box | null>;
  coveredBy: Array<string | null>;
};

for (const { width, height } of SIZES) {
  test.describe(`start boy on the production build at ${width}x${height}`, () => {
    test.use({ viewport: { width, height } });

    test('one boy from the new sprite file, loaded, crisp, evenly scaled and fully visible', async ({
      page,
    }) => {
      const pageErrors: string[] = [];
      const requested: string[] = [];
      page.on('pageerror', (e) => pageErrors.push(e.message));
      page.on('request', (r) => {
        if (r.url().startsWith(ORIGIN)) requested.push(r.url());
      });

      await page.goto(PAGE_URL);
      await expect(page.locator('[data-hero-scene]')).toBeVisible();
      await expect(page.locator('[data-region="button"] button')).toBeVisible();

      const report: BoyReport = await page.evaluate(
        ({ regionNames }) => {
          const boyUrl = (el: Element): string => {
            if (el instanceof HTMLImageElement) return el.currentSrc || el.src;
            const bg = getComputedStyle(el).backgroundImage;
            const m = bg.match(/url\("?([^")]+)"?\)/);
            return m ? m[1] : '';
          };
          const isBoy = (el: Element) => {
            if (el instanceof HTMLImageElement) return el.src.includes('start-boy');
            return getComputedStyle(el).backgroundImage.includes('start-boy');
          };
          const toBox = (r: DOMRect): Box => ({
            x: r.left,
            y: r.top,
            width: r.width,
            height: r.height,
            right: r.right,
            bottom: r.bottom,
          });
          const boys = Array.from(document.querySelectorAll('*')).filter(isBoy);
          const boy = boys[0];
          const hero = document.querySelector('[data-hero-scene]')!;
          const scene = document.querySelector('[data-region="scene"]')!;
          const regions: Record<string, Box | null> = {};
          for (const n of regionNames) {
            const el = document.querySelector(`[data-region="${n}"]`);
            regions[n] = el ? toBox(el.getBoundingClientRect()) : null;
          }
          if (!boy) {
            return {
              count: boys.length,
              url: '',
              rendering: '',
              rect: toBox(new DOMRect(0, 0, 0, 0)),
              hero: toBox(hero.getBoundingClientRect()),
              scene: toBox(scene.getBoundingClientRect()),
              regions,
              coveredBy: [],
            };
          }
          const r = boy.getBoundingClientRect();
          // Points on the boy's box; each must be a visible part of the scene, not title, dialogue or button.
          const pts = [
            [r.left + r.width / 2, r.top + r.height / 2],
            [r.left + 2, r.top + 2],
            [r.right - 2, r.top + 2],
            [r.left + 2, r.bottom - 2],
            [r.right - 2, r.bottom - 2],
          ];
          const coveredBy = pts.map(([x, y]) => {
            const top = document.elementFromPoint(x, y);
            const owner = top?.closest('[data-region="title"], [data-region="dialogue"], [data-region="button"]');
            return owner ? (owner.getAttribute('data-region') ?? 'other') : null;
          });
          return {
            count: boys.length,
            url: boyUrl(boy),
            rendering: getComputedStyle(boy).imageRendering,
            rect: toBox(r),
            hero: toBox(hero.getBoundingClientRect()),
            scene: toBox(scene.getBoundingClientRect()),
            regions,
            coveredBy,
          };
        },
        { regionNames: ['title', 'dialogue', 'button'] },
      );

      // exactly one boy, drawn from the new sprite file under the base path
      expect(report.count, 'boys drawn from start-boy').toBe(1);
      expect(report.url).toMatch(/\/Worldseed\/.*start-boy[^/]*\.png$/);

      // the file loads successfully and is the 192x88 sheet
      const res = await page.request.get(report.url);
      expect(res.status(), 'start-boy file status').toBe(200);
      expect(res.headers()['content-type'] ?? '').toMatch(/image\/png/);
      const natural = await page.evaluate(
        (src) =>
          new Promise<{ w: number; h: number }>((resolveSize, reject) => {
            const img = new Image();
            img.onload = () => resolveSize({ w: img.naturalWidth, h: img.naturalHeight });
            img.onerror = () => reject(new Error(`failed to load ${src}`));
            img.src = src;
          }),
        report.url,
      );
      expect(natural).toEqual({ w: SHEET_W, h: SHEET_H });

      // no request for the old boy-idle sprite, and every app request is under the base path
      expect(requested.filter((u) => /boy-idle/.test(u))).toEqual([]);
      const appRequests = requested.filter((u) => new URL(u).origin === ORIGIN);
      expect(appRequests.filter((u) => !new URL(u).pathname.startsWith(BASE))).toEqual([]);

      // pixelated rendering, and one frame's box keeps the sprite's 48:88 shape
      expect(['pixelated', 'crisp-edges']).toContain(report.rendering);
      const { rect, hero, scene, regions } = report;
      const scaleX = rect.width / FRAME_W;
      const scaleY = rect.height / FRAME_H;
      expect(rect.width).toBeGreaterThan(0);
      expect(Math.abs(scaleX - scaleY), 'same scale on both axes').toBeLessThanOrEqual(0.02 * scaleX);

      // the boy is drawn at the scene's own pixel scale, not stretched or shrunk separately
      const heroScale = hero.width / 320;
      expect(Math.abs(scaleX - heroScale), 'boy scale matches the scene scale').toBeLessThanOrEqual(
        0.02 * heroScale,
      );

      // fully inside the viewport and inside the scene
      expect(rect.x).toBeGreaterThanOrEqual(-0.5);
      expect(rect.y).toBeGreaterThanOrEqual(-0.5);
      expect(rect.right).toBeLessThanOrEqual(width + 0.5);
      expect(rect.bottom).toBeLessThanOrEqual(height + 0.5);
      expect(rect.x).toBeGreaterThanOrEqual(scene.x - 0.5);
      expect(rect.y).toBeGreaterThanOrEqual(scene.y - 0.5);
      expect(rect.right).toBeLessThanOrEqual(scene.right + 0.5);
      expect(rect.bottom).toBeLessThanOrEqual(scene.bottom + 0.5);

      // not covered by the title, dialogue or button, at its centre and near each corner
      expect(report.coveredBy.filter((c) => c !== null)).toEqual([]);
      for (const n of ['title', 'dialogue', 'button']) {
        const b = regions[n];
        expect(b, `${n} region rendered`).not.toBeNull();
        const overlap =
          Math.min(rect.right, b!.right) - Math.max(rect.x, b!.x) > 0 &&
          Math.min(rect.bottom, b!.bottom) - Math.max(rect.y, b!.y) > 0;
        expect(overlap, `boy box overlaps ${n}`).toBe(false);
      }

      expect(pageErrors, 'uncaught errors').toEqual([]);
    });
  });
}
