import { test, expect, type Page } from '@playwright/test';
import { VIEWPORTS } from './viewports';
import { waitForLayoutSettled } from './settle';

// The cottage door in the garden: a tap on the drawn door, off its centre or on its centre
// (where the boy walks onto it), returns the boy to the room. Desktop uses the mouse,
// the phone uses touch.
const STORAGE_KEY = 'worldseed.gameState.v1';
const ROOM = '[data-room-screen]';
const GARDEN = '[data-garden-screen]';
const GARDEN_CANVAS = `${GARDEN} [data-region="viewport"] canvas`;

// Cottage door of the garden art (320x180), its base-centre point.
const DOOR = { x: 165, y: 95 };
// The drawn door away from its centre: left and up of DOOR, inside the door's hit area.
const DOOR_OFF_CENTRE = { x: 155, y: 78 };

type Pt = { x: number; y: number };

const desktop = VIEWPORTS.find((v) => v.name === 'desktop')!;
const phone = VIEWPORTS.find((v) => v.name === 'modern-mobile')!;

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

async function expectInRoom(page: Page): Promise<void> {
  await expect(page.locator(ROOM)).toBeVisible({ timeout: 30000 });
  await expect(page.locator(GARDEN)).toHaveCount(0);
  await expect
    .poll(async () => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}').screen, STORAGE_KEY), {
      timeout: 15000,
    })
    .toBe('room');
}

async function expectJournalHasReturn(page: Page): Promise<void> {
  await expect
    .poll(async () => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}').journal, STORAGE_KEY), {
      timeout: 15000,
    })
    .toContain('Went back inside');
}

test.describe('desktop, mouse', () => {
  test.use({ viewport: { width: desktop.width, height: desktop.height } });

  test('mouse click on the drawn door away from its centre ends in the room', async ({ page }) => {
    test.setTimeout(120000);
    await enterGarden(page);
    const p = await toClient(page, DOOR_OFF_CENTRE);
    await page.mouse.click(p.x, p.y);
    await expectInRoom(page);
    await expectJournalHasReturn(page);
  });

  test('walking onto the door with a mouse click on its centre ends in the room', async ({ page }) => {
    test.setTimeout(120000);
    await enterGarden(page);
    const p = await toClient(page, DOOR);
    await page.mouse.click(p.x, p.y);
    await expectInRoom(page);
  });
});

test.describe('phone, touch', () => {
  test.use({
    viewport: { width: phone.width, height: phone.height },
    hasTouch: true,
    isMobile: true,
  });

  test('touch tap on the drawn door away from its centre ends in the room', async ({ page }) => {
    test.setTimeout(120000);
    await enterGarden(page);
    const p = await toClient(page, DOOR_OFF_CENTRE);
    await page.touchscreen.tap(p.x, p.y);
    await expectInRoom(page);
    await expectJournalHasReturn(page);
  });

  test('walking onto the door by touch on its centre ends in the room', async ({ page }) => {
    test.setTimeout(120000);
    await enterGarden(page);
    const p = await toClient(page, DOOR);
    await page.touchscreen.tap(p.x, p.y);
    await expectInRoom(page);
  });
});
