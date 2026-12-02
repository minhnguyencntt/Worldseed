import { test, expect, type Page } from '@playwright/test';
import { waitForLayoutSettled } from './settle';

// Search the wardrobe, loot it, search again and see the empty line, then reload and see it still empty.
// Run once by mouse (desktop) and once by touch (phone). Starts from empty storage in the boy's room.
const ROOM = '[data-room-screen]';
const START = '[data-start-screen]';
const ROOM_CANVAS = `${ROOM} [data-region="viewport"] canvas`;
const BAR = `${ROOM} [data-action-bar]`;
const DIALOGUE_TEXT = '[data-region="dialogue"] [data-dialogue-text]';
const WARDROBE = { x: 270, y: 50 };
const EMPTY_LINE = /only bare hooks and a few loose threads remain in the wardrobe/i;

type Input = 'mouse' | 'touch';

/** Tap a point given in room coordinates (320x180) on the Phaser canvas, mirroring its integer zoom. */
async function tapRoom(page: Page, input: Input, rx: number, ry: number): Promise<void> {
  await waitForLayoutSettled(page);
  const canvas = page.locator(ROOM_CANVAS);
  const box = await canvas.boundingBox();
  if (!box) throw new Error('room canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  const x = box.x + box.width / 2 + (rx - 160) * zoom;
  const y = box.y + box.height / 2 + (ry - 90) * zoom;
  if (input === 'touch') {
    await page.touchscreen.tap(x, y);
  } else {
    await page.mouse.click(x, y);
  }
}

/** Press a button in the action bar, by mouse click or by touch tap. */
async function press(page: Page, input: Input, action: string): Promise<void> {
  await waitForLayoutSettled(page);
  const button = page.locator(`${BAR} [data-action="${action}"]`);
  if (input === 'touch') {
    await button.tap();
  } else {
    await button.click();
  }
}

/** Tap the wardrobe and wait for the boy to arrive (the Inspect/Search/Loot bar shows). */
async function tapWardrobeAndWaitForBar(page: Page, input: Input): Promise<void> {
  await tapRoom(page, input, WARDROBE.x, WARDROBE.y);
  await expect(page.locator(`${BAR} [data-action="search"]`)).toBeVisible({ timeout: 30000 });
}

/** After a reload, the room may sit behind the start screen; start the adventure again if so. */
async function ensureRoom(page: Page): Promise<void> {
  await expect(page.locator(`${START}, ${ROOM}`).first()).toBeVisible({ timeout: 15000 });
  if (await page.locator(START).count()) {
    await waitForLayoutSettled(page);
    await page.getByRole('button', { name: /start adventure/i }).click();
    await expect(page.locator(START)).toHaveCount(0, { timeout: 5000 });
  }
  await expect(page.locator(ROOM)).toBeVisible();
  await expect(page.locator(ROOM_CANVAS)).toBeVisible();
}

async function startFresh(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await ensureRoom(page);
}

const MODES: { input: Input; name: string; use: Parameters<typeof test.use>[0] }[] = [
  {
    input: 'mouse',
    name: 'mouse',
    use: { viewport: { width: 1280, height: 720 } },
  },
  {
    input: 'touch',
    name: 'touch',
    use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
  },
];

for (const mode of MODES) {
  test.describe(`search after loot, ${mode.name}`, () => {
    test.use(mode.use);

    test('wardrobe: search, loot, search again shows the empty line, and it is still empty after reload', async ({ page }) => {
      test.setTimeout(150000);
      const input = mode.input;

      await startFresh(page);
      const text = page.locator(DIALOGUE_TEXT);

      // search and loot the wardrobe
      await tapWardrobeAndWaitForBar(page, input);
      await press(page, input, 'search');
      await expect(text, 'first search').toHaveText(/travel cloak/i, { timeout: 10000 });
      await press(page, input, 'loot');
      await expect(text, 'loot').toHaveText(/you take the travel cloak/i, { timeout: 10000 });

      // search again: the empty line
      await tapWardrobeAndWaitForBar(page, input);
      await press(page, input, 'search');
      await expect(text, 'second search is empty').toHaveText(EMPTY_LINE, { timeout: 10000 });

      // reload: the wardrobe is still empty
      await page.reload();
      await ensureRoom(page);
      await tapWardrobeAndWaitForBar(page, input);
      await press(page, input, 'search');
      await expect(text, 'search after reload is empty').toHaveText(EMPTY_LINE, { timeout: 10000 });
    });
  });
}
