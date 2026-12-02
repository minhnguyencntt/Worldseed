import { test, expect, type Page } from '@playwright/test';
import { waitForLayoutSettled } from './settle';
import { VIEWPORTS } from './viewports';

// At every constraint viewport (incl. landscape phone) the START OVER button and its confirm dialog
// are fully inside the viewport, with no horizontal overflow, and overlap neither the bag nor the dialogue.
const STORAGE_KEY = 'worldseed.gameState.v1';
const ROOM = '[data-room-screen]';
const GARDEN = '[data-garden-screen]';
const BUTTON = '[data-start-over-button]';
const BAG = 'button[aria-label="Open inventory"]';
const DIALOG = '[data-confirm-dialog]';
const PANEL = '[data-confirm-panel]';
const DIALOGUE = '[data-region="dialogue"]';

interface R { x: number; y: number; width: number; height: number }

const seed = (screen: string) => ({
  version: 2, started: true, screen, position: { x: 150, y: 120 }, facing: 'down',
  dialogueLine: '', looted: [], inventory: [], journal: [],
});

async function rect(page: Page, selector: string): Promise<R> {
  const box = await page.locator(selector).first().boundingBox();
  if (!box) throw new Error(`${selector} has no box`);
  return box;
}

const intersects = (a: R, b: R) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

async function inside(page: Page, selector: string, vw: number, vh: number, label: string) {
  const r = await rect(page, selector);
  expect(r.x, `${label} left`).toBeGreaterThanOrEqual(-0.5);
  expect(r.y, `${label} top`).toBeGreaterThanOrEqual(-0.5);
  expect(r.x + r.width, `${label} right`).toBeLessThanOrEqual(vw + 0.5);
  expect(r.y + r.height, `${label} bottom`).toBeLessThanOrEqual(vh + 0.5);
}

async function noHorizontalOverflow(page: Page) {
  const o = await page.evaluate(() => ({
    doc: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    body: document.body.scrollWidth - document.documentElement.clientWidth,
  }));
  expect(o.doc, 'document horizontal overflow').toBeLessThanOrEqual(0);
  expect(o.body, 'body horizontal overflow').toBeLessThanOrEqual(0);
}

for (const screen of ['room', 'garden'] as const) {
  for (const vp of VIEWPORTS) {
    test(`${screen} at ${vp.name} ${vp.width}x${vp.height}: START OVER button and dialog fit`, async ({ page }) => {
      test.setTimeout(60000);
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/');
      await page.evaluate(([k, v]) => localStorage.setItem(k, v), [STORAGE_KEY, JSON.stringify(seed(screen))]);
      await page.reload();
      await expect(page.locator(screen === 'room' ? ROOM : GARDEN)).toBeVisible({ timeout: 15000 });
      await waitForLayoutSettled(page);

      // button
      await expect(page.locator(BUTTON)).toBeVisible();
      await inside(page, BUTTON, vp.width, vp.height, 'button');
      const btn = await rect(page, BUTTON);
      expect(btn.width, 'button width').toBeGreaterThanOrEqual(44);
      expect(btn.height, 'button height').toBeGreaterThanOrEqual(44);
      expect(intersects(btn, await rect(page, BAG)), 'button x bag').toBe(false);
      expect(intersects(btn, await rect(page, DIALOGUE)), 'button x dialogue').toBe(false);
      await noHorizontalOverflow(page);

      // dialog
      await page.locator(BUTTON).click();
      await expect(page.locator(DIALOG)).toBeVisible();
      await waitForLayoutSettled(page);
      await inside(page, PANEL, vp.width, vp.height, 'dialog panel');
      for (const name of ['CANCEL', 'START OVER']) {
        const sel = page.locator(DIALOG).getByRole('button', { name });
        await expect(sel).toBeVisible();
        const b = await sel.boundingBox();
        expect(b, `${name} box`).not.toBeNull();
        expect(b!.x).toBeGreaterThanOrEqual(-0.5);
        expect(b!.y).toBeGreaterThanOrEqual(-0.5);
        expect(b!.x + b!.width).toBeLessThanOrEqual(vp.width + 0.5);
        expect(b!.y + b!.height).toBeLessThanOrEqual(vp.height + 0.5);
        expect(b!.height, `${name} height`).toBeGreaterThanOrEqual(44);
      }
      // question text is not clipped inside the panel
      const clipped = await page.evaluate((sel) => {
        const p = document.querySelector(sel) as HTMLElement;
        return p.scrollHeight - p.clientHeight > 1 || p.scrollWidth - p.clientWidth > 1;
      }, PANEL);
      expect(clipped, 'dialog panel content clipped').toBe(false);
      await noHorizontalOverflow(page);

      // the dialog covers the screen, so it sits over the bag and dialogue as a modal and blocks them
      const panel = await rect(page, PANEL);
      expect(panel.width).toBeLessThanOrEqual(vp.width);
      await page.keyboard.press('Escape');
      await expect(page.locator(DIALOG)).toHaveCount(0);
    });
  }
}
