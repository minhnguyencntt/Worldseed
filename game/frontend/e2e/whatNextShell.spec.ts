import { test, expect, type Page, type Locator } from '@playwright/test';
import { waitForLayoutSettled } from './settle';

// WHAT NEXT? from the shell (the button beside the bag and START OVER) on three screens: the room with
// the door choice open, the outside view (LOOK OUTSIDE) and the garden (GO OUTSIDE). On a desktop the
// shell is driven by mouse clicks; on a phone by touch taps. One idea is sent and listed; another is
// cancelled and stores nothing, and the save is unchanged by the cancel. The e2e server uses a
// throwaway database (see playwright.config.ts), so the API reads only what this run stored.
const STORAGE_KEY = 'worldseed.gameState.v1';
const START = '[data-start-screen]';
const ROOM = '[data-room-screen]';
const GARDEN = '[data-garden-screen]';
const ROOM_CANVAS = `${ROOM} [data-region="viewport"] canvas`;
const DOOR_CHOICE = '[data-door-choice]';
const SHELL_WHAT_NEXT = '[data-what-next-button]';
const DIALOG = '[data-suggestion-panel]';
const DOOR = { x: 160, y: 170 };
const ROOM_ID = 'boys-room';
const GARDEN_ID = 'garden';
const OUTSIDE_ROOM_ID = 'outside-view';

type Input = 'mouse' | 'touch';

interface Screen {
  name: string;
  /** Room (or garden) and object the dialog saves against: the door on the room with the door choice open, none on the outside view or in the garden. */
  roomId: string;
  objectId: string;
  open(page: Page, input: Input): Promise<void>;
}

async function enterRoom(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator(START)).toBeVisible();
  await page.getByRole('button', { name: /start adventure/i }).click();
  await expect(page.locator(START)).toHaveCount(0, { timeout: 5000 });
  await expect(page.locator(ROOM_CANVAS)).toBeVisible({ timeout: 15000 });
  await waitForLayoutSettled(page);
}

/** Tap a point given in room coordinates on the room canvas, mirroring its integer zoom. */
async function tapWorld(page: Page, rx: number, ry: number, input: Input): Promise<void> {
  await waitForLayoutSettled(page);
  const box = await page.locator(ROOM_CANVAS).boundingBox();
  if (!box) throw new Error('room canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  const x = box.x + box.width / 2 + (rx - 160) * zoom;
  const y = box.y + box.height / 2 + (ry - 90) * zoom;
  if (input === 'touch') await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

async function press(locator: Locator, input: Input): Promise<void> {
  if (input === 'touch') await locator.tap();
  else await locator.click();
}

async function openDoorChoice(page: Page, input: Input): Promise<void> {
  await tapWorld(page, DOOR.x, DOOR.y, input);
  await expect(page.locator(DOOR_CHOICE)).toBeVisible({ timeout: 30000 });
  await waitForLayoutSettled(page);
}

const SCREENS: Screen[] = [
  {
    name: 'room with the door choice open',
    roomId: ROOM_ID,
    objectId: 'door',
    open: openDoorChoice,
  },
  {
    name: 'outside view',
    roomId: OUTSIDE_ROOM_ID,
    objectId: '',
    open: async (page, input) => {
      await openDoorChoice(page, input);
      await press(page.locator(`${DOOR_CHOICE} [data-action="look"]`), input);
      await expect(page.locator('[data-action="back"]')).toBeVisible({ timeout: 10000 });
      await waitForLayoutSettled(page);
    },
  },
  {
    name: 'garden',
    roomId: GARDEN_ID,
    objectId: '',
    open: async (page, input) => {
      await openDoorChoice(page, input);
      await press(page.locator(`${DOOR_CHOICE} [data-action="go"]`), input);
      await expect(page.locator(GARDEN)).toBeVisible({ timeout: 10000 });
      await expect(page.locator(ROOM)).toHaveCount(0);
      await expect(page.locator(`${GARDEN} [data-region="viewport"] canvas`)).toBeVisible();
      await waitForLayoutSettled(page);
    },
  },
];

async function savedRaw(page: Page): Promise<string | null> {
  return page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
}

async function storedPrompts(page: Page, roomId: string, objectId: string): Promise<string[]> {
  const params = new URLSearchParams({ roomId, objectId });
  const res = await page.request.get(`/api/suggestions?${params.toString()}`);
  expect(res.ok()).toBe(true);
  const rows = (await res.json()) as Array<{ prompt: string }>;
  return rows.map((r) => r.prompt);
}

async function openShellWhatNext(page: Page, input: Input): Promise<void> {
  await press(page.locator(SHELL_WHAT_NEXT), input);
  await expect(page.locator(DIALOG)).toBeVisible({ timeout: 10000 });
  await waitForLayoutSettled(page);
}

const dialogButton = (page: Page, name: string): Locator =>
  page.locator(DIALOG).getByRole('button', { name, exact: true });

const inputs: Array<{ input: Input; viewport: { width: number; height: number }; touch: boolean }> = [
  { input: 'mouse', viewport: { width: 1366, height: 768 }, touch: false },
  { input: 'touch', viewport: { width: 390, height: 844 }, touch: true },
];

for (const { input, viewport, touch } of inputs) {
  test.describe(`WHAT NEXT? from the shell by ${input}, ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport, hasTouch: touch, isMobile: touch });

    for (const screen of SCREENS) {
      test(`${screen.name}: a sent idea is listed, a cancelled idea stores nothing and leaves the save unchanged`, async ({
        page,
      }) => {
        test.setTimeout(150000);
        const tag = `${input} ${screen.name} ${Date.now()}`;
        const sent = `Sent idea ${tag}`;
        const cancelled = `Cancelled idea ${tag}`;

        await enterRoom(page);
        await screen.open(page, input);

        // SEND one idea from the shell.
        await openShellWhatNext(page, input);
        await page.locator(`${DIALOG} textarea`).fill(sent);
        await press(dialogButton(page, 'SEND'), input);
        await expect(page.locator(DIALOG)).toHaveCount(0, { timeout: 10000 });
        await waitForLayoutSettled(page);

        // The sent idea is listed the next time the dialog opens on this screen.
        await openShellWhatNext(page, input);
        await expect(page.locator(`${DIALOG} ul li`).filter({ hasText: sent })).toHaveCount(1, { timeout: 10000 });
        expect(await storedPrompts(page, screen.roomId, screen.objectId)).toContain(sent);

        // CANCEL another idea: nothing is stored and the save is the same as before the dialog opened.
        await page.locator(`${DIALOG} textarea`).fill(cancelled);
        const saveBeforeCancel = await savedRaw(page);
        await press(dialogButton(page, 'CANCEL'), input);
        await expect(page.locator(DIALOG)).toHaveCount(0, { timeout: 10000 });
        await waitForLayoutSettled(page);

        expect(await savedRaw(page)).toBe(saveBeforeCancel);
        const prompts = await storedPrompts(page, screen.roomId, screen.objectId);
        expect(prompts).toContain(sent);
        expect(prompts).not.toContain(cancelled);
      });
    }
  });
}
