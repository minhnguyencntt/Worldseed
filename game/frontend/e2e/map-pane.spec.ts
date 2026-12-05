import { test, expect, type Page } from '@playwright/test';
import { waitForLayoutSettled } from './settle';

// The map from the Backpack, in the room and in the garden, at a small phone portrait and landscape
// (320x568 and 568x320). Tapping the map row opens the places picture with the four place names;
// the picture, the names and CLOSE are inside the viewport, do not overlap the top-right HUD buttons
// (bag, START OVER, WHAT NEXT?), and nothing scrolls sideways. A tap cannot reach the game behind the
// map. CLOSE (>= 44x44) returns to the Backpack with the map still in it.
const STORAGE_KEY = 'worldseed.gameState.v1';
const ROOM = '[data-room-screen]';
const GARDEN = '[data-garden-screen]';
const ROOM_CANVAS = `${ROOM} [data-region="viewport"] canvas`;
const GARDEN_CANVAS = `${GARDEN} [data-region="viewport"] canvas`;
const PLACE_NAMES = ['room', 'garden', 'winter garden', 'village'];

const SIZES = [
  { width: 320, height: 568 },
  { width: 568, height: 320 },
];
const SCREENS = [
  { name: 'room', screenSel: ROOM, canvas: ROOM_CANVAS, position: { x: 160, y: 130 } },
  { name: 'garden', screenSel: GARDEN, canvas: GARDEN_CANVAS, position: { x: 165, y: 105 } },
] as const;

interface Saved {
  position: { x: number; y: number };
}

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  page.on('requestfailed', (r) => errors.push(`requestfailed: ${r.url()}`));
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(`http ${r.status()}: ${r.url()}`);
  });
  return errors;
}

async function saved(page: Page): Promise<Saved | null> {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Saved) : null;
  }, STORAGE_KEY);
}

/** A started save with the map in the Backpack, on the given screen. No start button is pressed. */
async function enterWithMap(page: Page, screen: (typeof SCREENS)[number]): Promise<void> {
  await page.goto('/');
  await page.evaluate(
    ([key, data]) => localStorage.setItem(key, data),
    [
      STORAGE_KEY,
      JSON.stringify({
        version: 2,
        started: true,
        screen: screen.name,
        position: screen.position,
        facing: 'down',
        doorUnlocked: true,
        dialogueLine: '',
        looted: [],
        inventory: [
          {
            id: 'map',
            name: 'Map',
            description: 'A folded map of the Known world, with a green mark far away.',
            icon: 'map',
          },
        ],
        journal: ['Found a map under the bed'],
      }),
    ] as [string, string],
  );
  await page.reload();
  await expect(page.locator(screen.screenSel)).toBeVisible({ timeout: 15000 });
  await expect(page.locator(screen.canvas)).toBeVisible({ timeout: 15000 });
  await page.evaluate(() => document.fonts.ready);
  await waitForLayoutSettled(page);
}

/** Opens the Backpack, then taps the map row in it. */
async function openMapFromBackpack(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Open inventory' }).click();
  const backpack = page.locator('[data-inventory]');
  await expect(backpack).toBeVisible();
  const row = backpack.locator('[data-item="map"]');
  await expect(row).toBeVisible();
  const box = await row.boundingBox();
  expect(box, 'map row has a box').not.toBeNull();
  expect(box!.width, 'map row is at least 44 px wide').toBeGreaterThanOrEqual(44);
  expect(box!.height, 'map row is at least 44 px tall').toBeGreaterThanOrEqual(44);
  await row.click();
  await expect(page.locator('[data-map]')).toBeVisible();
}

interface Rect {
  name: string;
  x: number;
  y: number;
  right: number;
  bottom: number;
}

interface Geometry {
  vw: number;
  vh: number;
  docScrollW: number;
  docClientW: number;
  mapScrollW: number;
  mapClientW: number;
  fontFamily: string;
  pictureSrc: string;
  places: string[];
  close: Rect | null;
  picture: Rect | null;
  nameBoxes: Rect[];
  hud: Rect[];
  /** Each picture, name and CLOSE: its centre is hit by itself or one of its own children. */
  visibleAtCentre: Record<string, boolean>;
  /** Points on the room's canvas, behind the map: each one is hit by the map, not the game. */
  canvasPointsHitMap: boolean[];
}

async function measure(page: Page, screen: (typeof SCREENS)[number]): Promise<Geometry> {
  return page.evaluate(
    (canvasSel) => {
      const rect = (name: string, el: Element | null): Rect | null => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { name, x: r.left, y: r.top, right: r.right, bottom: r.bottom };
      };
      const map = document.querySelector<HTMLElement>('[data-map]')!;
      const pic = map.querySelector<HTMLImageElement>('img');
      const names = [...map.querySelectorAll<HTMLElement>('[data-place]')];
      const close = map.querySelector<HTMLElement>('button[data-action="close"]');
      const hudEls: Array<[string, Element | null]> = [
        ['bag', document.querySelector('button[aria-label="Open inventory"]')],
        ['start over', document.querySelector('[data-start-over-button]')],
        ['what next', document.querySelector('[data-what-next-button]')],
      ];
      const centreHit = (el: Element): boolean => {
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !!hit && el.contains(hit);
      };
      const visibleAtCentre: Record<string, boolean> = {};
      if (pic) visibleAtCentre.picture = centreHit(pic);
      names.forEach((el, i) => (visibleAtCentre[`name ${i + 1}`] = centreHit(el)));
      if (close) visibleAtCentre.close = centreHit(close);

      const canvas = document.querySelector<HTMLElement>(canvasSel);
      const canvasPointsHitMap: boolean[] = [];
      if (canvas) {
        const c = canvas.getBoundingClientRect();
        const inset = 2;
        // the canvas can extend past the viewport edge; only the visible part can be tapped
        const left = Math.max(c.left, 0) + inset;
        const top = Math.max(c.top, 0) + inset;
        const right = Math.min(c.right, window.innerWidth) - inset;
        const bottom = Math.min(c.bottom, window.innerHeight) - inset;
        const pts = [
          [(left + right) / 2, (top + bottom) / 2],
          [left, top],
          [right, top],
          [left, bottom],
          [right, bottom],
        ];
        for (const [x, y] of pts) {
          const hit = document.elementFromPoint(x, y);
          canvasPointsHitMap.push(!!hit && !!hit.closest('[data-map]'));
        }
      }
      return {
        vw: window.innerWidth,
        vh: window.innerHeight,
        docScrollW: document.documentElement.scrollWidth,
        docClientW: document.documentElement.clientWidth,
        mapScrollW: map.scrollWidth,
        mapClientW: map.clientWidth,
        fontFamily: getComputedStyle(map).fontFamily,
        pictureSrc: pic?.getAttribute('src') ?? '',
        places: names.map((el) => (el.textContent ?? '').trim().toLowerCase()),
        close: rect('close', close),
        picture: rect('picture', pic),
        nameBoxes: names.map((el, i) => rect(`name ${i + 1}`, el)!),
        hud: hudEls.map(([name, el]) => rect(name, el)!).filter(Boolean),
        visibleAtCentre,
        canvasPointsHitMap,
      };
    },
    screen.canvas,
  );
}

function overlapArea(a: Rect, b: Rect): number {
  const w = Math.min(a.right, b.right) - Math.max(a.x, b.x);
  const h = Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

for (const size of SIZES) {
  for (const screen of SCREENS) {
    test.describe(`map from the Backpack in the ${screen.name} at ${size.width}x${size.height}`, () => {
      test.use({ viewport: size });

      test('opens the picture and four names inside the screen, clear of the HUD, and CLOSE returns to the Backpack', async ({ page }) => {
        test.setTimeout(90000);
        const errors = collectErrors(page);

        await enterWithMap(page, screen);
        await openMapFromBackpack(page);

        const geo = await measure(page, screen);

        // the picture and the four names are shown, with the place names as live pixel-font text
        expect(geo.pictureSrc).toMatch(/art\/map\/places-map\.png$/);
        expect(geo.places).toEqual(PLACE_NAMES);
        expect(geo.fontFamily).toContain('Worldseed Pixel');

        // every picture, name and CLOSE is inside the viewport and not hidden under something else
        const shown: Rect[] = [...(geo.picture ? [geo.picture] : []), ...geo.nameBoxes, ...(geo.close ? [geo.close] : [])];
        expect(shown).toHaveLength(6);
        for (const r of shown) {
          expect(r.x, `${r.name} inside the left edge`).toBeGreaterThanOrEqual(-0.5);
          expect(r.y, `${r.name} inside the top edge`).toBeGreaterThanOrEqual(-0.5);
          expect(r.right, `${r.name} inside the right edge`).toBeLessThanOrEqual(geo.vw + 0.5);
          expect(r.bottom, `${r.name} inside the bottom edge`).toBeLessThanOrEqual(geo.vh + 0.5);
        }
        for (const [name, hit] of Object.entries(geo.visibleAtCentre)) {
          expect(hit, `${name} is what the player sees at its centre`).toBe(true);
        }

        // nothing in the picture, the names or CLOSE sits on a HUD button of the top-right row
        for (const r of shown) {
          for (const h of geo.hud) {
            expect(overlapArea(r, h), `${r.name} overlaps the ${h.name} button`).toBe(0);
          }
        }
        expect(geo.hud.map((h) => h.name)).toEqual(['bag', 'start over', 'what next']);

        // no sideways scrolling, of the page or of the map view
        expect(geo.docScrollW, 'page does not scroll sideways').toBeLessThanOrEqual(geo.docClientW + 0.5);
        expect(geo.mapScrollW, 'map view does not scroll sideways').toBeLessThanOrEqual(geo.mapClientW + 0.5);

        // the map covers the game: taps on the room's canvas land on the map, and the boy does not move
        expect(geo.canvasPointsHitMap).toHaveLength(5);
        expect(geo.canvasPointsHitMap.every(Boolean), 'taps on the room behind reach the map, not the game').toBe(true);
        const before = await saved(page);
        const canvasBox = await page.locator(screen.canvas).boundingBox();
        expect(canvasBox).not.toBeNull();
        await page.mouse.click(canvasBox!.x + canvasBox!.width / 2, canvasBox!.y + canvasBox!.height / 2);
        await page.waitForTimeout(800);
        await expect(page.locator('[data-map]')).toBeVisible();
        expect((await saved(page))?.position).toEqual(before?.position);

        // CLOSE is at least 44x44 and returns to the Backpack, with the map still in it
        const close = page.locator('[data-map] button[data-action="close"]');
        await expect(close).toBeVisible();
        const closeBox = await close.boundingBox();
        expect(closeBox!.width).toBeGreaterThanOrEqual(44);
        expect(closeBox!.height).toBeGreaterThanOrEqual(44);
        await close.click();
        await expect(page.locator('[data-map]')).toBeHidden();

        const backpack = page.locator('[data-inventory]');
        await expect(backpack).toBeVisible();
        await expect(backpack.locator('[data-item="map"]')).toHaveCount(1);
        await expect(backpack.locator('[data-item="map"]')).toBeVisible();

        // the Backpack's own CLOSE still closes it, and the room is back
        await backpack.getByRole('button', { name: 'Close backpack' }).click();
        await expect(backpack).toBeHidden();
        await expect(page.locator(screen.screenSel)).toBeVisible();

        expect(errors).toEqual([]);
      });
    });
  }
}
