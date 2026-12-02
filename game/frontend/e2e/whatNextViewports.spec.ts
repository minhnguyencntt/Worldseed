import { test, expect, type Page } from '@playwright/test';
import { waitForLayoutSettled } from './settle';
import { VIEWPORTS as SHARED_VIEWPORTS } from './viewports';

// The shared profiles plus a short landscape phone (568x320), where the garden title sits under the shell row.
const VIEWPORTS = [...SHARED_VIEWPORTS, { name: 'small-landscape', width: 568, height: 320 }] as const;

// At every constraints viewport, on the room with the door choice open, the outside view and the garden,
// the WHAT NEXT? dialog opened from the shell shows fully: the shell buttons (bag, START OVER, WHAT NEXT?)
// are each at least 44x44, inside the viewport and not overlapping, and the dialog's panel, heading,
// target, action buttons, prompt, CANCEL and SEND are inside the viewport with no overlap and no
// horizontal overflow. DOM geometry only; the throwaway database is used for the dialog's saves.
const START = '[data-start-screen]';
const ROOM = '[data-room-screen]';
const GARDEN = '[data-garden-screen]';
const ROOM_CANVAS = `${ROOM} [data-region="viewport"] canvas`;
const DOOR_CHOICE = '[data-door-choice]';
const DIALOG = '[data-suggestion-panel]';
const SHELL = {
  bag: '[data-inventory-button]',
  startOver: '[data-start-over-button]',
  whatNext: '[data-what-next-button]',
};
const DOOR = { x: 160, y: 170 };

interface Rect {
  label: string;
  x: number;
  y: number;
  r: number;
  b: number;
  w: number;
  h: number;
}

interface Screen {
  name: string;
  open(page: Page): Promise<void>;
}

async function enterRoom(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await waitForLayoutSettled(page);
  await expect(page.locator(START)).toBeVisible();
  await page.getByRole('button', { name: /start adventure/i }).click();
  await expect(page.locator(START)).toHaveCount(0, { timeout: 5000 });
  await expect(page.locator(ROOM_CANVAS)).toBeVisible({ timeout: 15000 });
  await expect(page.locator('[data-room-viewport][data-canvas-ready="true"]')).toBeVisible({ timeout: 15000 });
}

async function tapWorld(page: Page, rx: number, ry: number): Promise<void> {
  await waitForLayoutSettled(page);
  const box = await page.locator(ROOM_CANVAS).boundingBox();
  if (!box) throw new Error('room canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  await page.mouse.click(box.x + box.width / 2 + (rx - 160) * zoom, box.y + box.height / 2 + (ry - 90) * zoom);
}

async function openDoorChoice(page: Page): Promise<void> {
  await tapWorld(page, DOOR.x, DOOR.y);
  await expect(page.locator(DOOR_CHOICE)).toBeVisible({ timeout: 30000 });
  await waitForLayoutSettled(page);
}

const SCREENS: Screen[] = [
  { name: 'room with the door choice open', open: openDoorChoice },
  {
    name: 'outside view',
    open: async (page) => {
      await openDoorChoice(page);
      await page.locator(`${DOOR_CHOICE} [data-action="look"]`).click();
      await expect(page.locator('[data-action="back"]')).toBeVisible({ timeout: 10000 });
      await waitForLayoutSettled(page);
    },
  },
  {
    name: 'garden',
    open: async (page) => {
      await openDoorChoice(page);
      await page.locator(`${DOOR_CHOICE} [data-action="go"]`).click();
      await expect(page.locator(GARDEN)).toBeVisible({ timeout: 10000 });
      await expect(page.locator(ROOM)).toHaveCount(0);
      await waitForLayoutSettled(page);
    },
  },
];

async function rectOf(page: Page, selector: string, label: string): Promise<Rect> {
  const box = await page.locator(selector).first().boundingBox();
  expect(box, `${label} is visible`).not.toBeNull();
  const b = box!;
  return { label, x: b.x, y: b.y, r: b.x + b.width, b: b.y + b.height, w: b.width, h: b.height };
}

function intersects(a: Rect, c: Rect): boolean {
  return a.x < c.r - 0.5 && c.x < a.r - 0.5 && a.y < c.b - 0.5 && c.y < a.b - 0.5;
}

function assertInside(rect: Rect, vw: number, vh: number): void {
  expect(rect.x, `${rect.label} left edge`).toBeGreaterThanOrEqual(-0.5);
  expect(rect.y, `${rect.label} top edge`).toBeGreaterThanOrEqual(-0.5);
  expect(rect.r, `${rect.label} right edge`).toBeLessThanOrEqual(vw + 0.5);
  expect(rect.b, `${rect.label} bottom edge`).toBeLessThanOrEqual(vh + 0.5);
}

function assertNoOverlaps(rects: Rect[]): void {
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      expect(intersects(rects[i], rects[j]), `${rects[i].label} overlaps ${rects[j].label}`).toBe(false);
    }
  }
}

for (const vp of VIEWPORTS) {
  test.describe(`WHAT NEXT? shell and dialog fit at ${vp.name} ${vp.width}x${vp.height}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    for (const screen of SCREENS) {
      test(`${screen.name}: shell buttons and dialog are inside, at least 44x44, and do not overlap`, async ({ page }) => {
        test.setTimeout(90000);
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));

        await enterRoom(page);
        await screen.open(page);

        // Shell row: the three buttons beside each other, touch-sized and inside the viewport.
        // Measured before the dialog opens: the WHAT NEXT? button steps aside while the dialog is open.
        await waitForLayoutSettled(page);
        const shell = [
          await rectOf(page, SHELL.bag, 'bag'),
          await rectOf(page, SHELL.startOver, 'START OVER'),
          await rectOf(page, SHELL.whatNext, 'WHAT NEXT?'),
        ];
        for (const s of shell) {
          assertInside(s, vp.width, vp.height);
          expect(s.w, `${s.label} width`).toBeGreaterThanOrEqual(43.5);
          expect(s.h, `${s.label} height`).toBeGreaterThanOrEqual(43.5);
        }
        assertNoOverlaps(shell);

        // The screen's title (signboard) must not sit under the shell buttons.
        const titles = await page.locator('.signboard__title').evaluateAll((els) =>
          els
            .map((el) => el.getBoundingClientRect())
            .filter((r) => r.width > 0 && r.height > 0)
            .map((r) => ({ label: 'title', x: r.left, y: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height })),
        );
        expect(titles.length, 'screen has a title').toBeGreaterThan(0);
        for (const t of titles) {
          for (const s of shell) expect(intersects(s, t), `${s.label} overlaps the title`).toBe(false);
        }

        await page.locator(SHELL.whatNext).click();
        await expect(page.locator(DIALOG)).toBeVisible({ timeout: 10000 });
        await waitForLayoutSettled(page);

        // Dialog panel inside the viewport.
        const panel = await rectOf(page, DIALOG, 'dialog');
        assertInside(panel, vp.width, vp.height);

        // Every visible control and heading in the dialog: inside the viewport, text not clipped, no overlaps.
        const items = await page
          .locator(`${DIALOG} h2, ${DIALOG} button, ${DIALOG} textarea`)
          .evaluateAll((els) =>
            els
              .filter((el) => {
                const r = el.getBoundingClientRect();
                return r.width > 0 && r.height > 0;
              })
              .map((el) => {
                const r = el.getBoundingClientRect();
                const h = el as HTMLElement;
                const text = (el.textContent ?? '').trim().slice(0, 30);
                return {
                  label: text || el.tagName.toLowerCase(),
                  x: r.left,
                  y: r.top,
                  r: r.right,
                  b: r.bottom,
                  w: r.width,
                  h: r.height,
                  overflowX: h.scrollWidth - h.clientWidth,
                };
              }),
          );
        expect(items.length, 'dialog has controls').toBeGreaterThan(0);
        for (const item of items) {
          assertInside(item, vp.width, vp.height);
          expect(item.overflowX, `${item.label} text overflows its box`).toBeLessThanOrEqual(1);
        }
        assertNoOverlaps(items);

        const pageOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(pageOverflow, 'horizontal page overflow').toBeLessThanOrEqual(0);
        expect(errors, errors.join('\n')).toEqual([]);
      });
    }
  });
}
