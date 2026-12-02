import { test, expect, type Page } from '@playwright/test';
import { waitForLayoutSettled } from './settle';

// The START OVER confirm dialog fits its panel: no scrolling or clipping, buttons at least 44x44.
const STORAGE_KEY = 'worldseed.gameState.v1';
const BUTTON = '[data-start-over-button]';
const PANEL = '[data-confirm-panel]';

const VIEWPORTS = [
  { width: 320, height: 568 },
  { width: 375, height: 667 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 768, height: 1024 },
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
  { width: 844, height: 390 },
];

function seed(screen: 'room' | 'garden') {
  return {
    version: 2,
    started: true,
    screen,
    position: { x: 150, y: 120 },
    facing: 'left',
    dialogueLine: '',
    looted: [],
    inventory: [],
    journal: [],
  };
}

async function openDialog(page: Page, screen: 'room' | 'garden'): Promise<void> {
  await page.goto('/');
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [STORAGE_KEY, JSON.stringify(seed(screen))]);
  await page.reload();
  await expect(page.locator(screen === 'room' ? '[data-room-screen]' : '[data-garden-screen]')).toBeVisible({
    timeout: 15000,
  });
  await waitForLayoutSettled(page);
  await page.locator(BUTTON).click();
  await expect(page.locator(PANEL)).toBeVisible();
}

for (const screen of ['room', 'garden'] as const) {
  for (const vp of VIEWPORTS) {
    test(`${screen} ${vp.width}x${vp.height}: confirm dialog fits its panel`, async ({ page }) => {
      test.setTimeout(60000);
      await page.setViewportSize(vp);
      await openDialog(page, screen);

      const m = await page.locator(PANEL).evaluate((el) => ({
        sh: el.scrollHeight,
        ch: el.clientHeight,
        sw: el.scrollWidth,
        cw: el.clientWidth,
      }));
      expect(m.sh).toBeLessThanOrEqual(m.ch);
      expect(m.sw).toBeLessThanOrEqual(m.cw);

      const buttons = page.locator(`${PANEL} button`);
      expect(await buttons.count()).toBe(2);
      for (let i = 0; i < 2; i++) {
        const box = await buttons.nth(i).boundingBox();
        expect(box).not.toBeNull();
        expect(box!.width).toBeGreaterThanOrEqual(44);
        expect(box!.height).toBeGreaterThanOrEqual(44);
        expect(box!.x).toBeGreaterThanOrEqual(0);
        expect(box!.y).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width).toBeLessThanOrEqual(vp.width);
        expect(box!.y + box!.height).toBeLessThanOrEqual(vp.height);
      }
    });
  }
}
