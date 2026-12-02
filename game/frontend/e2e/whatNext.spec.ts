import { test, expect, type Page } from '@playwright/test';

// WHAT NEXT? from the bookshelf: an idea is sent through the dialog and read back from the API,
// the four action bar controls fit their viewport, CANCEL, Escape and an outside tap store nothing,
// and arrow keys typed in the prompt do not move the boy. The e2e server uses a throwaway database
// (see playwright.config.ts), so the API reads only what this run stored.
const STORAGE_KEY = 'worldseed.gameState.v1';
const ROOM = '[data-room-screen]';
const START = '[data-start-screen]';
const ACTION_BAR = `${ROOM} [data-action-bar]`;
const DIALOG = '[data-suggestion-panel]';
const PROMPT = `${DIALOG} textarea`;
const ROOM_ID = 'boys-room';
const OBJECT_ID = 'bookshelf';
// Bookshelf anchor in room coordinates (320x180), as defined in src/room/rooms/boysRoom.ts.
const BOOKSHELF = { x: 60, y: 40 };

interface Saved {
  position: { x: number; y: number };
}

interface Stored {
  roomId: string;
  objectId: string;
  action: string;
  prompt: string;
}

async function saved(page: Page): Promise<Saved | null> {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Saved) : null;
  }, STORAGE_KEY);
}

async function listStored(page: Page): Promise<Stored[]> {
  const res = await page.request.get(`/api/suggestions?roomId=${ROOM_ID}&objectId=${OBJECT_ID}`);
  expect(res.ok()).toBe(true);
  return (await res.json()) as Stored[];
}

async function enterRoom(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator(START)).toBeVisible();
  await page.getByRole('button', { name: /start adventure/i }).click();
  await expect(page.locator(START)).toHaveCount(0, { timeout: 5000 });
  await expect(page.locator(ROOM)).toBeVisible();
  await expect(page.locator(`${ROOM} [data-region="viewport"] canvas`)).toBeVisible();
}

/** Tap a point given in room coordinates on the Phaser canvas, mirroring its integer zoom. */
async function tapRoom(page: Page, rx: number, ry: number): Promise<void> {
  const canvas = page.locator(`${ROOM} [data-region="viewport"] canvas`);
  const box = await canvas.boundingBox();
  if (!box) throw new Error('room canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  await page.mouse.click(box.x + box.width / 2 + (rx - 160) * zoom, box.y + box.height / 2 + (ry - 90) * zoom);
}

/** Open the bookshelf's WHAT NEXT? dialog: tap the shelf, wait for the bar, tap WHAT NEXT?. */
async function openWhatNextOnBookshelf(page: Page): Promise<void> {
  await tapRoom(page, BOOKSHELF.x, BOOKSHELF.y);
  const whatNext = page.locator(`${ACTION_BAR} [data-action="what-next"]`);
  await expect(whatNext).toBeVisible({ timeout: 30000 });
  await whatNext.click();
  await expect(page.locator(DIALOG)).toBeVisible({ timeout: 10000 });
}

/** Wait until the boy stops (two equal positions 300 ms apart), so arrow-key checks compare a still boy. */
async function waitForStillBoy(page: Page): Promise<Saved['position']> {
  let previous = (await saved(page))?.position;
  await expect
    .poll(async () => {
      await page.waitForTimeout(300);
      const now = (await saved(page))?.position;
      const still = JSON.stringify(now) === JSON.stringify(previous);
      previous = now;
      return still;
    }, { timeout: 15000 })
    .toBe(true);
  return previous as Saved['position'];
}

const VIEWPORTS = [
  { name: 'phone', viewport: { width: 390, height: 844 } },
  { name: 'desktop', viewport: { width: 1366, height: 768 } },
];

for (const { name, viewport } of VIEWPORTS) {
  test.describe(`WHAT NEXT? on the bookshelf, ${name}`, () => {
    test.use({ viewport });

    test('an idea sent from the bookshelf is read back from the API for that room and object', async ({ page }) => {
      test.setTimeout(120000);
      const idea = `Read the letter aloud (${name} ${Date.now()})`;

      await enterRoom(page);
      await openWhatNextOnBookshelf(page);

      await page.locator(`${DIALOG} [data-action="search"]`).click();
      await page.locator(PROMPT).fill(idea);
      await page.getByRole('button', { name: 'SEND' }).click();
      await expect(page.locator(DIALOG)).toHaveCount(0, { timeout: 10000 });
      await expect(page.locator(`${ROOM} [data-region="dialogue"] [data-dialogue-text]`)).toHaveText(
        /your idea for the bookshelf was saved/i,
      );

      const stored = await listStored(page);
      expect(stored.some((s) => s.prompt === idea && s.roomId === ROOM_ID && s.objectId === OBJECT_ID && s.action === 'search')).toBe(true);
    });

    test('the four action bar controls are at least 44x44, inside the viewport, with no overflow', async ({ page }) => {
      test.setTimeout(120000);
      await enterRoom(page);
      await tapRoom(page, BOOKSHELF.x, BOOKSHELF.y);
      const bar = page.locator(ACTION_BAR);
      await expect(bar).toBeVisible({ timeout: 30000 });

      const controls = bar.locator('[data-action]');
      await expect(controls).toHaveCount(4);
      const boxes = await controls.evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          return { w: r.width, h: r.height, left: r.left, right: r.right, label: el.textContent };
        }),
      );
      const width = viewport.width;
      for (const box of boxes) {
        expect(box.w, `${box.label} width`).toBeGreaterThanOrEqual(44);
        expect(box.h, `${box.label} height`).toBeGreaterThanOrEqual(44);
        expect(box.left, `${box.label} left edge`).toBeGreaterThanOrEqual(0);
        expect(box.right, `${box.label} right edge`).toBeLessThanOrEqual(width);
      }

      const barOverflow = await bar.evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(barOverflow).toBeLessThanOrEqual(0);
      const pageOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(pageOverflow).toBeLessThanOrEqual(0);
    });

    test('CANCEL, Escape and an outside tap store nothing', async ({ page }) => {
      test.setTimeout(150000);
      const tag = `${name} ${Date.now()}`;
      const cancelled = `cancelled ${tag}`;
      const escaped = `escaped ${tag}`;
      const outside = `outside ${tag}`;

      await enterRoom(page);
      const before = (await listStored(page)).length;

      // CANCEL
      await openWhatNextOnBookshelf(page);
      await page.locator(PROMPT).fill(cancelled);
      await page.getByRole('button', { name: 'CANCEL' }).click();
      await expect(page.locator(DIALOG)).toHaveCount(0, { timeout: 10000 });

      // Escape
      await openWhatNextOnBookshelf(page);
      await page.locator(PROMPT).fill(escaped);
      await page.locator(PROMPT).press('Escape');
      await expect(page.locator(DIALOG)).toHaveCount(0, { timeout: 10000 });

      // outside tap on the backdrop, away from the centred panel
      await openWhatNextOnBookshelf(page);
      await page.locator(PROMPT).fill(outside);
      await page.mouse.click(4, 4);
      await expect(page.locator(DIALOG)).toHaveCount(0, { timeout: 10000 });

      const stored = await listStored(page);
      expect(stored.length).toBe(before);
      expect(stored.some((s) => [cancelled, escaped, outside].includes(s.prompt))).toBe(false);
    });

    test('arrow keys typed in the prompt do not move the boy', async ({ page }) => {
      test.setTimeout(120000);
      await enterRoom(page);
      await openWhatNextOnBookshelf(page);
      const still = await waitForStillBoy(page);

      const prompt = page.locator(PROMPT);
      await prompt.focus();
      for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowDown']) {
        await prompt.press(key);
      }
      await expect(prompt).toHaveValue('');
      await page.waitForTimeout(500);
      expect((await saved(page))?.position).toEqual(still);
    });
  });
}
