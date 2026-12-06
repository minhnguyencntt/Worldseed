import { test, expect, type Page } from '@playwright/test';
import { findHorizontalOverflow } from './geometry';
import { waitForLayoutSettled } from './settle';

// WATCH A VISITOR on short landscape and portrait phones. The visit's room canvas takes the same box the
// room canvas had before the visit (never full-screen), so the boy stays on screen. The diary panel never
// overlaps the HUD button row; on landscape it sits in a column beside the room, clear of the room canvas,
// and the room is not veiled, so the boy stays visible. On portrait the diary never overlaps the signboard.
// There is no horizontal overflow, and STOP (during the visit) and CLOSE (after it) can be tapped.
// Self-contained: starts a fresh game in its own browser context and needs no other spec.

const START_BUTTON = '[data-region="button"] button';
const ROOM_SCREEN = '[data-room-screen]';
const ROOM_CANVAS = `${ROOM_SCREEN} [data-region="viewport"] canvas`;
const SIGNBOARD = '[data-signboard]';
const HUD_BUTTON = '.hud-button';
const WATCH = '[data-watch-visitor-button]';
const VISIT_ROOM = '.visit-room';
const VISIT_ROOM_CANVAS = '.visit-room canvas';
const DIARY = '[data-visitor-diary]';
const PANEL = `${DIARY} .visitor-diary__panel`;
const ENTRY = `${DIARY} [data-entry]`;
const STOP = `${DIARY} [data-action="stop"]`;
const CLOSE = `${DIARY} [data-action="close"]`;

interface Viewport {
  name: string;
  width: number;
  height: number;
  /** Landscape phones: the diary is a column beside the room, so the room must stay clear of it. */
  landscape: boolean;
}

const VIEWPORTS: Viewport[] = [
  { name: 'landscape-568x320', width: 568, height: 320, landscape: true },
  { name: 'portrait-390x844', width: 390, height: 844, landscape: false },
  { name: 'portrait-320x568', width: 320, height: 568, landscape: false },
];

/** Pixel tolerance for comparing two boxes: sub-pixel rounding only. */
const TOL = 1;

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
}

async function boxOf(page: Page, selector: string): Promise<Box | null> {
  const b = await page.locator(selector).first().boundingBox();
  if (!b) return null;
  return { x: b.x, y: b.y, width: b.width, height: b.height, right: b.x + b.width, bottom: b.y + b.height };
}

/** The boxes of every visible HUD button, read before a visit hides the HUD. */
async function hudBoxes(page: Page): Promise<Box[]> {
  const boxes: Box[] = [];
  for (const el of await page.locator(HUD_BUTTON).all()) {
    const b = await el.boundingBox();
    if (b && b.width > 0 && b.height > 0) {
      boxes.push({ x: b.x, y: b.y, width: b.width, height: b.height, right: b.x + b.width, bottom: b.y + b.height });
    }
  }
  return boxes;
}

function overlaps(a: Box, b: Box): boolean {
  const w = Math.min(a.right, b.right) - Math.max(a.x, b.x);
  const h = Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y);
  return w > TOL && h > TOL;
}

function insideViewport(b: Box, vw: number, vh: number): boolean {
  return b.x >= -TOL && b.y >= -TOL && b.right <= vw + TOL && b.bottom <= vh + TOL;
}

function sameBox(a: Box, b: Box): boolean {
  return (
    Math.abs(a.x - b.x) <= TOL &&
    Math.abs(a.y - b.y) <= TOL &&
    Math.abs(a.width - b.width) <= TOL &&
    Math.abs(a.height - b.height) <= TOL
  );
}

/** Starts a fresh game and stands in the boy's room with WATCH A VISITOR on screen. */
async function openFreshRoom(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await page.locator(START_BUTTON).click();
  await expect(page.locator(ROOM_SCREEN)).toBeVisible({ timeout: 15000 });
  await waitForLayoutSettled(page);
  const roomCanvas = await boxOf(page, ROOM_CANVAS);
  expect(roomCanvas, 'room canvas is on screen before the visit').not.toBeNull();
  const watch = await boxOf(page, WATCH);
  expect(watch, 'WATCH A VISITOR is on screen').not.toBeNull();
  expect(insideViewport(watch!, width, height), 'WATCH A VISITOR is inside the viewport').toBe(true);
  const signboard = await boxOf(page, SIGNBOARD);
  expect(signboard, 'the room signboard is on screen before the visit').not.toBeNull();
  return { roomCanvas: roomCanvas!, hud: await hudBoxes(page), signboard: signboard! };
}

/** Presses WATCH A VISITOR and waits until the diary is shown with its first attempt logged. */
async function startVisit(page: Page) {
  await page.locator(WATCH).click();
  await expect(page.locator(DIARY)).toBeVisible({ timeout: 10000 });
  await expect(page.locator(VISIT_ROOM_CANVAS)).toBeVisible({ timeout: 10000 });
  await expect.poll(() => page.locator(ENTRY).count(), { timeout: 30000 }).toBeGreaterThan(0);
}

/** The room as it was before the visit: the boxes a visit must respect. */
interface RoomBefore {
  roomCanvas: Box;
  hud: Box[];
  signboard: Box;
}

async function expectDiaryClearOfRoomAndHud(page: Page, vp: Viewport, before: RoomBefore, when: string) {
  const { width, height } = vp;
  const visitRoom = await boxOf(page, VISIT_ROOM_CANVAS);
  expect(visitRoom, `${when}: the visit's room canvas is on screen`).not.toBeNull();
  expect(sameBox(visitRoom!, before.roomCanvas), `${when}: room canvas keeps its size and position`).toBe(true);
  expect(insideViewport(visitRoom!, width, height), `${when}: room canvas inside the viewport`).toBe(true);

  const panel = await boxOf(page, PANEL);
  expect(panel, `${when}: diary panel is on screen`).not.toBeNull();
  expect(insideViewport(panel!, width, height), `${when}: diary panel inside the viewport`).toBe(true);
  for (const [i, button] of before.hud.entries()) {
    expect(overlaps(panel!, button), `${when}: diary panel does not overlap HUD button ${i}`).toBe(false);
  }

  if (vp.landscape) {
    expect(overlaps(panel!, visitRoom!), `${when}: diary panel does not overlap the room canvas`).toBe(false);
    // The boy is visible while exploring: the room is not veiled by the diary.
    const veil = await page.locator(DIARY).evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(alphaOf(veil), `${when}: the diary does not veil the room`).toBe(0);
    const roomStyle = await page
      .locator(VISIT_ROOM)
      .evaluate((el) => ({ opacity: getComputedStyle(el).opacity, visibility: getComputedStyle(el).visibility }));
    expect(roomStyle, `${when}: the visit's room is shown`).toEqual({ opacity: '1', visibility: 'visible' });
  } else {
    expect(overlaps(panel!, before.signboard), `${when}: diary panel does not overlap the signboard`).toBe(false);
  }

  const overflow = await findHorizontalOverflow(page);
  expect(overflow.documentOverflow, `${when}: no horizontal page overflow`).toBe(false);
  expect(overflow.offenders, `${when}: no element runs past the right edge`).toEqual([]);
}

/** Alpha channel of a computed CSS colour such as `rgba(0, 0, 0, 0.5)`; 1 when there is no alpha part. */
function alphaOf(color: string): number {
  const m = color.match(/rgba?\(([^)]+)\)/);
  if (!m) return color === 'transparent' ? 0 : 1;
  const parts = m[1].split(',').map((p) => p.trim());
  return parts.length === 4 ? Number(parts[3]) : 1;
}

async function expectTappable(page: Page, selector: string, width: number, height: number, label: string) {
  const button = page.locator(selector);
  await expect(button, `${label} is visible`).toBeVisible();
  const box = await boxOf(page, selector);
  expect(box, `${label} has a box`).not.toBeNull();
  expect(box!.width, `${label} width >= 44`).toBeGreaterThanOrEqual(44);
  expect(box!.height, `${label} height >= 44`).toBeGreaterThanOrEqual(44);
  expect(insideViewport(box!, width, height), `${label} is inside the viewport`).toBe(true);
}

for (const vp of VIEWPORTS) {
  test.describe(`visitor diary at ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('during a visit the room keeps its place and the diary clears it and the HUD; STOP ends the visit', async ({ page }) => {
      test.setTimeout(120000);
      const before = await openFreshRoom(page, vp.width, vp.height);
      await startVisit(page);

      await expectDiaryClearOfRoomAndHud(page, vp, before, 'during the visit');
      await expectTappable(page, STOP, vp.width, vp.height, 'STOP');

      await page.locator(STOP).click();
      await expect(page.locator(DIARY), 'STOP ends the visit and hides the diary').toBeHidden();
      await expect(page.locator(VISIT_ROOM), 'STOP removes the visit room').toHaveCount(0);
      await expect(page.locator(ROOM_SCREEN), 'the player room is shown again').toBeVisible();
    });

    test('after a visit ends the diary clears the room and the HUD; CLOSE can be tapped', async ({ page }) => {
      test.setTimeout(240000);
      const before = await openFreshRoom(page, vp.width, vp.height);
      await startVisit(page);

      await expect(page.locator(CLOSE), 'the visit finishes and CLOSE is shown').toBeVisible({ timeout: 200000 });
      await expect(page.locator(STOP), 'STOP gives way to CLOSE').toBeHidden();

      await expectDiaryClearOfRoomAndHud(page, vp, before, 'after the visit');
      await expectTappable(page, CLOSE, vp.width, vp.height, 'CLOSE');

      await page.locator(CLOSE).click();
      await expect(page.locator(DIARY), 'CLOSE hides the diary').toBeHidden();
      await expect(page.locator(VISIT_ROOM), 'CLOSE removes the visit room').toHaveCount(0);
      await expect(page.locator(ROOM_SCREEN), 'the player room is shown again').toBeVisible();
    });
  });
}
