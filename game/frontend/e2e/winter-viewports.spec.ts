import { test, expect, type Page } from '@playwright/test';
import { VIEWPORTS } from './viewports';
import { waitForLayoutSettled } from './settle';
import { findHorizontalOverflow, findOverlaps } from './geometry';

// The world choice and the winter screen at every mandatory viewport (plus a landscape phone):
// no horizontal overflow, no overlaps between the main pieces, no clipped text, and every control inside the viewport.
const ROOM = '[data-room-screen]';
const WORLD_CHOICE = '[data-world-choice]';
const WINTER = '[data-winter-screen]';
const ROOM_CANVAS = `${ROOM} [data-region="viewport"] canvas`;
const DOOR = { x: 160, y: 170 };
const STORAGE_KEY = 'worldseed.gameState.v1';

const WORLD_CHOICE_OVERLAP = [
  `${WORLD_CHOICE} .world-choice__question`,
  `${WORLD_CHOICE} [data-action="garden"]`,
  `${WORLD_CHOICE} [data-action="winter"]`,
  `${WORLD_CHOICE} [data-action="cancel"]`,
];
const WORLD_CHOICE_TEXT = [`${WORLD_CHOICE} .world-choice__question`, `${WORLD_CHOICE} .world-choice__label`];
const WORLD_CHOICE_CONTROLS = [`${WORLD_CHOICE} [data-action="garden"]`, `${WORLD_CHOICE} [data-action="winter"]`, `${WORLD_CHOICE} [data-action="cancel"]`];

const WINTER_OVERLAP = [
  `${WINTER} [data-region="viewport"]`,
  `${WINTER} [data-region="dialogue"]`,
];
const WINTER_TEXT = [`${WINTER} [data-dialogue-text]`];

async function clickRoom(page: Page, rx: number, ry: number): Promise<void> {
  await waitForLayoutSettled(page);
  const box = await page.locator(ROOM_CANVAS).boundingBox();
  if (!box) throw new Error('room canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  await page.mouse.click(box.x + box.width / 2 + (rx - 160) * zoom, box.y + box.height / 2 + (ry - 90) * zoom);
}

async function enterRoom(page: Page): Promise<void> {
  // A started save in the room with the door unlocked (the key is already taken), at the room's spawn.
  await page.goto('/');
  await page.evaluate((key) => {
    localStorage.setItem(
      key,
      JSON.stringify({
        version: 2,
        started: true,
        screen: 'room',
        position: { x: 160, y: 130 },
        facing: 'down',
        doorUnlocked: true,
        dialogueLine: '',
        looted: [],
        inventory: [],
        journal: [],
      }),
    );
  }, STORAGE_KEY);
  await page.reload();
  await waitForLayoutSettled(page);
  await expect(page.locator(ROOM_CANVAS)).toBeVisible({ timeout: 15000 });
  await expect(page.locator('[data-room-viewport][data-canvas-ready="true"]')).toBeVisible({ timeout: 15000 });
}

/** Opens the world choice through GO OUTSIDE at the door. */
async function openWorldChoice(page: Page): Promise<void> {
  await clickRoom(page, DOOR.x, DOOR.y);
  await expect(page.locator('[data-door-choice]')).toBeVisible({ timeout: 30000 });
  await waitForLayoutSettled(page);
  await page.locator('[data-door-choice] [data-action="go"]').click();
  await expect(page.locator(WORLD_CHOICE)).toBeVisible();
  await waitForLayoutSettled(page);
}

/** Text clipped by its own box, controls or text outside the viewport, and touch targets under 44px. */
async function findBoxProblems(page: Page, text: string[], controls: string[]): Promise<string[]> {
  return page.evaluate(
    ({ text, controls }) => {
      const problems: string[] = [];
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const label = (el: Element): string => {
        const id = el.id ? `#${el.id}` : '';
        return `${el.tagName.toLowerCase()}${id} "${(el.textContent ?? '').trim().slice(0, 30)}"`;
      };
      const visible = (el: Element): boolean => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      };
      for (const sel of text) {
        for (const el of Array.from(document.querySelectorAll(sel))) {
          if (!visible(el)) continue;
          const h = el as HTMLElement;
          if (h.scrollWidth > h.clientWidth + 1 && h.clientWidth > 0) {
            problems.push(`horizontally clipped: ${label(el)} sw=${h.scrollWidth} cw=${h.clientWidth}`);
          }
          const r = el.getBoundingClientRect();
          if (r.left < -0.5 || r.right > vw + 0.5) problems.push(`outside viewport width: ${label(el)}`);
        }
      }
      for (const sel of controls) {
        for (const el of Array.from(document.querySelectorAll(sel))) {
          if (!visible(el)) continue;
          const r = el.getBoundingClientRect();
          if (r.left < -0.5 || r.top < -0.5 || r.right > vw + 0.5 || r.bottom > vh + 0.5) {
            problems.push(`control outside viewport: ${label(el)} ${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`);
          }
          if (r.width < 43.5 || r.height < 43.5) {
            problems.push(`touch target too small: ${label(el)} ${r.width.toFixed(1)}x${r.height.toFixed(1)}`);
          }
        }
      }
      return problems;
    },
    { text, controls },
  );
}

async function assertNoProblems(page: Page, overlaps: string[], text: string[], controls: string[]): Promise<void> {
  await waitForLayoutSettled(page);
  const overflow = await findHorizontalOverflow(page);
  const pairs = await findOverlaps(page, overlaps);
  const boxProblems = await findBoxProblems(page, text, controls);
  const problems = [
    ...(overflow.documentOverflow ? ['document scrolls horizontally'] : []),
    ...overflow.offenders.map((o) => `wider than the viewport: ${o}`),
    ...pairs.map(([a, b]) => `overlap: ${a} x ${b}`),
    ...boxProblems,
  ];
  expect(problems, problems.join('\n')).toEqual([]);
}

test('the spec covers every mandatory viewport', () => {
  const sizes = VIEWPORTS.map((v) => `${v.width}x${v.height}`);
  for (const s of ['320x568', '375x667', '390x844', '430x932', '768x1024', '1366x768', '1920x1080']) {
    expect(sizes).toContain(s);
  }
});

for (const vp of VIEWPORTS) {
  const size = `${vp.width}x${vp.height}`;
  test.describe(`winter world views at ${size}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test(`world choice at ${size}`, async ({ page }) => {
      test.setTimeout(90000);
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await enterRoom(page);
      await openWorldChoice(page);
      await expect(page.locator(`${WORLD_CHOICE} [data-action="garden"]`)).toBeVisible();
      await expect(page.locator(`${WORLD_CHOICE} [data-action="winter"]`)).toBeVisible();
      await expect(page.locator(`${WORLD_CHOICE} [data-action="cancel"]`)).toBeVisible();
      await assertNoProblems(page, WORLD_CHOICE_OVERLAP, WORLD_CHOICE_TEXT, WORLD_CHOICE_CONTROLS);
      expect(errors, errors.join('\n')).toEqual([]);
    });

    test(`winter screen at ${size}`, async ({ page }) => {
      test.setTimeout(90000);
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await enterRoom(page);
      await openWorldChoice(page);
      await page.locator(`${WORLD_CHOICE} [data-action="winter"]`).click();
      await expect(page.locator(WINTER)).toBeVisible({ timeout: 15000 });
      await expect(page.locator(`${WINTER} [data-region="viewport"] canvas`)).toBeVisible();
      await assertNoProblems(page, WINTER_OVERLAP, WINTER_TEXT, []);
      expect(errors, errors.join('\n')).toEqual([]);
    });
  });
}
