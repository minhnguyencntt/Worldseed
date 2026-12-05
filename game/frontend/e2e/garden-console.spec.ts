import { test, expect, type Page } from '@playwright/test';
import { VIEWPORTS } from './viewports';
import { waitForLayoutSettled } from './settle';

// The garden dialogue follows the player's latest action. Phone, touch only.
// - Tapping the green console (the Game Shell) by the pond walks the boy there; its line shows on arrival,
//   also when he already stands beside it.
// - The saved-idea confirmation ("Your idea was saved.") is replaced by the line of the next tapped object,
//   or removed by a walk to an empty spot (keyboard walking too) without clearing other dialogue.
// - After the confirmation was replaced, the next idea shows the confirmation again and is stored.
const STORAGE_KEY = 'worldseed.gameState.v1';
const GARDEN = '[data-garden-screen]';
const GARDEN_CANVAS = `${GARDEN} [data-region="viewport"] canvas`;
const DIALOGUE_TEXT = `${GARDEN} [data-region="dialogue"] [data-dialogue-text]`;
const WHAT_NEXT = '[data-what-next-button]';
const DIALOG = '[data-suggestion-panel]';
const SAVED_LINE = /your idea was saved\./i;
const CROW_LINE = 'COCK-A-DOODLE-DOO!';

// Garden-art points (320x180). The green console (the Game Shell) sits on the grass left of the pond;
// the hen is left of the path; the empty spot is open grass between the hen and the path, with no object.
const CONSOLE = { x: 190, y: 125 };
const HEN = { x: 120, y: 122 };
const EMPTY_SPOT = { x: 150, y: 118 };

type Pt = { x: number; y: number };

const phone = VIEWPORTS.find((v) => v.name === 'modern-mobile')!;

test.use({
  viewport: { width: phone.width, height: phone.height },
  hasTouch: true,
  isMobile: true,
});

async function enterGarden(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate((key) => {
    localStorage.setItem(
      key,
      JSON.stringify({
        version: 2,
        started: true,
        screen: 'garden',
        position: { x: 165, y: 105 },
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
  // A started save resumes straight onto the garden: no start button to press.
  await expect(page.locator(GARDEN_CANVAS)).toBeVisible({ timeout: 15000 });
  await waitForLayoutSettled(page);
}

// Client point of a garden-art point, using the same fit as the canvas (integer zoom when it fits).
async function toClient(page: Page, p: Pt): Promise<Pt> {
  await waitForLayoutSettled(page);
  const box = await page.locator(GARDEN_CANVAS).boundingBox();
  if (!box) throw new Error('garden canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  return { x: box.x + box.width / 2 + (p.x - 160) * zoom, y: box.y + box.height / 2 + (p.y - 90) * zoom };
}

async function tapWorld(page: Page, p: Pt): Promise<void> {
  const c = await toClient(page, p);
  await page.touchscreen.tap(c.x, c.y);
}

async function savedPosition(page: Page): Promise<Pt | null> {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const state = JSON.parse(raw) as { position?: Pt | null };
    return state.position ?? null;
  }, STORAGE_KEY);
}

/** Waits until the boy has walked to his new spot: the saved position changes once he arrives. */
async function waitForWalk(page: Page, from: Pt | null): Promise<void> {
  await expect
    .poll(async () => JSON.stringify(await savedPosition(page)), { timeout: 15000 })
    .not.toBe(JSON.stringify(from));
  await waitForLayoutSettled(page);
}

async function storedPrompts(page: Page, roomId: string, objectId: string): Promise<string[]> {
  const params = new URLSearchParams({ roomId, objectId });
  const res = await page.request.get(`/api/suggestions?${params.toString()}`);
  expect(res.ok()).toBe(true);
  const rows = (await res.json()) as Array<{ prompt: string }>;
  return rows.map((r) => r.prompt);
}

/** Sends one idea from the garden's WHAT NEXT? button; the saved-idea confirmation then shows in the dialogue. */
async function sendIdea(page: Page, idea: string): Promise<void> {
  await page.locator(WHAT_NEXT).tap();
  await expect(page.locator(DIALOG)).toBeVisible({ timeout: 10000 });
  await page.locator(`${DIALOG} textarea`).fill(idea);
  await page.locator(DIALOG).getByRole('button', { name: 'SEND', exact: true }).tap();
  await expect(page.locator(DIALOG)).toHaveCount(0, { timeout: 10000 });
  await expect(page.locator(DIALOGUE_TEXT)).toContainText(SAVED_LINE, { timeout: 10000 });
  await waitForLayoutSettled(page);
}

test.describe('garden console and dialogue, phone touch', () => {
  test('tapping the console walks the boy there and shows the console line on arrival', async ({ page }) => {
    test.setTimeout(120000);
    await enterGarden(page);
    const before = await savedPosition(page);
    await tapWorld(page, CONSOLE);
    await waitForWalk(page, before);
    await expect(page.locator(DIALOGUE_TEXT)).toContainText(/shell|console/i, { timeout: 15000 });
  });

  test('tapping the console again while already beside it shows its line again', async ({ page }) => {
    test.setTimeout(120000);
    await enterGarden(page);
    const before = await savedPosition(page);
    await tapWorld(page, CONSOLE);
    await waitForWalk(page, before);
    await expect(page.locator(DIALOGUE_TEXT)).toContainText(/shell|console/i, { timeout: 15000 });

    // Another object's line takes the box; the boy stays beside the console.
    await tapWorld(page, HEN);
    await expect(page.locator(DIALOGUE_TEXT)).toContainText(CROW_LINE, { timeout: 15000 });

    await tapWorld(page, CONSOLE);
    await expect(page.locator(DIALOGUE_TEXT)).toContainText(/shell|console/i, { timeout: 15000 });
    await expect(page.locator(DIALOGUE_TEXT)).not.toContainText(CROW_LINE);
  });

  test('a tap on the console replaces the saved-idea confirmation with the console line', async ({ page }) => {
    test.setTimeout(120000);
    await enterGarden(page);
    await sendIdea(page, `Console replaces saved ${Date.now()}`);

    const before = await savedPosition(page);
    await tapWorld(page, CONSOLE);
    await waitForWalk(page, before);
    await expect(page.locator(DIALOGUE_TEXT)).toContainText(/shell|console/i, { timeout: 15000 });
    await expect(page.locator(DIALOGUE_TEXT)).not.toContainText(SAVED_LINE);
  });

  test('a tap on another garden object replaces the saved-idea confirmation with its line', async ({ page }) => {
    test.setTimeout(120000);
    await enterGarden(page);
    await sendIdea(page, `Hen replaces saved ${Date.now()}`);

    await tapWorld(page, HEN);
    await expect(page.locator(DIALOGUE_TEXT)).toContainText(CROW_LINE, { timeout: 15000 });
    await expect(page.locator(DIALOGUE_TEXT)).not.toContainText(SAVED_LINE);
  });

  test('a walk to an empty spot removes the saved-idea confirmation', async ({ page }) => {
    test.setTimeout(120000);
    await enterGarden(page);
    await sendIdea(page, `Empty spot clears saved ${Date.now()}`);

    const before = await savedPosition(page);
    await tapWorld(page, EMPTY_SPOT);
    await waitForWalk(page, before);
    await expect(page.locator(DIALOGUE_TEXT)).not.toContainText(SAVED_LINE);
  });

  test('a walk to an empty spot keeps other dialogue that is showing', async ({ page }) => {
    test.setTimeout(120000);
    await enterGarden(page);
    await tapWorld(page, HEN);
    await expect(page.locator(DIALOGUE_TEXT)).toContainText(CROW_LINE, { timeout: 15000 });

    const before = await savedPosition(page);
    await tapWorld(page, EMPTY_SPOT);
    await waitForWalk(page, before);
    await expect(page.locator(DIALOGUE_TEXT)).toContainText(CROW_LINE);
  });

  test('keyboard walking removes the saved-idea confirmation', async ({ page }) => {
    test.setTimeout(120000);
    await enterGarden(page);
    await sendIdea(page, `Keyboard clears saved ${Date.now()}`);

    const before = await savedPosition(page);
    await page.keyboard.press('ArrowLeft');
    await waitForWalk(page, before);
    await expect(page.locator(DIALOGUE_TEXT)).not.toContainText(SAVED_LINE);
  });

  test('after the confirmation was replaced, the next idea shows it again and is stored', async ({ page }) => {
    test.setTimeout(150000);
    await enterGarden(page);
    await sendIdea(page, `First idea ${Date.now()}`);

    const before = await savedPosition(page);
    await tapWorld(page, CONSOLE);
    await waitForWalk(page, before);
    await expect(page.locator(DIALOGUE_TEXT)).not.toContainText(SAVED_LINE);

    const second = `Second idea after console ${Date.now()}`;
    await sendIdea(page, second);
    await expect(page.locator(DIALOGUE_TEXT)).toContainText(SAVED_LINE);
    expect(await storedPrompts(page, 'garden', '')).toContain(second);
  });
});
