import { test, expect, type Page } from '@playwright/test';
import { VIEWPORTS } from './viewports';
import { waitForLayoutSettled } from './settle';

// A tap on a hen in the garden makes it crow: the crow line shows in the dialogue panel.
// Desktop uses the mouse, the phone uses touch.
const STORAGE_KEY = 'worldseed.gameState.v1';
const GARDEN = '[data-garden-screen]';
const GARDEN_CANVAS = `${GARDEN} [data-region="viewport"] canvas`;
const DIALOGUE_TEXT = `${GARDEN} [data-region="dialogue"] [data-dialogue-text]`;
const CROW_LINE = 'COCK-A-DOODLE-DOO!';

// Hen of the garden art (320x180): bottom-centre anchor at (120, 138), 32x32 frame.
// The middle of its drawn frame is well inside its hit area.
const HEN = { x: 120, y: 122 };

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

test.describe('desktop, mouse', () => {
  test.use({ viewport: { width: desktop.width, height: desktop.height } });

  test('mouse click on a hen makes it crow: the crow line shows in the dialogue panel', async ({ page }) => {
    test.setTimeout(120000);
    await enterGarden(page);
    const p = await toClient(page, HEN);
    await page.mouse.click(p.x, p.y);
    await expect(page.locator(DIALOGUE_TEXT)).toContainText(CROW_LINE, { timeout: 15000 });
  });
});

test.describe('phone, touch', () => {
  test.use({
    viewport: { width: phone.width, height: phone.height },
    hasTouch: true,
    isMobile: true,
  });

  test('touch tap on a hen makes it crow: the crow line shows in the dialogue panel', async ({ page }) => {
    test.setTimeout(120000);
    await enterGarden(page);
    const p = await toClient(page, HEN);
    await page.touchscreen.tap(p.x, p.y);
    await expect(page.locator(DIALOGUE_TEXT)).toContainText(CROW_LINE, { timeout: 15000 });
  });
});
