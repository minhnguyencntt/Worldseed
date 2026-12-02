import { test, expect, type Page } from '@playwright/test';
import { waitForLayoutSettled } from './settle';

// START OVER on every started screen (room, outside view, garden): visible, CANCEL keeps everything,
// confirming gives a fresh game that is still fresh after a reload.
const STORAGE_KEY = 'worldseed.gameState.v1';
const START = '[data-start-screen]';
const ROOM = '[data-room-screen]';
const GARDEN = '[data-garden-screen]';
const ROOM_CANVAS = `${ROOM} [data-region="viewport"] canvas`;
const BUTTON = '[data-start-over-button]';
const DIALOG = '[data-confirm-dialog]';
const DOOR = { x: 160, y: 170 };

const CLOAK = { id: 'travel-cloak', name: 'Travel Cloak', description: 'A warm cloak.', icon: 'cloak' };

function seed(screen: 'room' | 'garden') {
  return {
    version: 2,
    started: true,
    screen,
    position: { x: 150, y: 120 },
    facing: 'left',
    dialogueLine: '',
    looted: ['wardrobe'],
    inventory: [CLOAK],
    journal: ['Stepped outside'],
  };
}

async function saved(page: Page): Promise<any | null> {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }, STORAGE_KEY);
}

async function resumeOn(page: Page, screen: 'room' | 'garden'): Promise<void> {
  await page.goto('/');
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [STORAGE_KEY, JSON.stringify(seed(screen))]);
  await page.reload();
  await expect(page.locator(screen === 'room' ? ROOM : GARDEN)).toBeVisible({ timeout: 15000 });
  await waitForLayoutSettled(page);
}

async function openOutside(page: Page): Promise<void> {
  await waitForLayoutSettled(page);
  const box = await page.locator(ROOM_CANVAS).boundingBox();
  if (!box) throw new Error('room canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  await page.mouse.click(box.x + box.width / 2 + (DOOR.x - 160) * zoom, box.y + box.height / 2 + (DOOR.y - 90) * zoom);
  const choice = page.locator('[data-door-choice]');
  await expect(choice).toBeVisible({ timeout: 30000 });
  await choice.locator('[data-action="look"]').click();
  await expect(page.locator('[data-action="back"]')).toBeVisible({ timeout: 15000 });
}

const SCREENS = ['room', 'outside', 'garden'] as const;

async function gotoScreen(page: Page, which: (typeof SCREENS)[number]): Promise<void> {
  await resumeOn(page, which === 'garden' ? 'garden' : 'room');
  if (which === 'outside') await openOutside(page);
  await waitForLayoutSettled(page);
}

test.describe('START OVER', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('is hidden on the start screen', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await expect(page.locator(START)).toBeVisible();
    await expect(page.locator(BUTTON)).toHaveCount(0);
  });

  for (const which of SCREENS) {
    test(`${which}: visible, CANCEL keeps the game, confirm gives a fresh game, also after reload`, async ({ page }) => {
      test.setTimeout(90000);
      await gotoScreen(page, which);

      const button = page.getByRole('button', { name: 'START OVER' }).and(page.locator(BUTTON));
      await expect(button).toBeVisible();
      await expect(page.locator(BUTTON)).toHaveCount(1);

      const before = await saved(page);
      expect(before?.started).toBe(true);
      const screenSelector = which === 'garden' ? GARDEN : ROOM;
      const bagBefore = await page.locator('[data-item]').count();

      // CANCEL: nothing changes
      await button.click();
      const dialog = page.locator(DIALOG);
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText('START OVER? YOUR JOURNEY SO FAR WILL BE LOST.');
      await dialog.getByRole('button', { name: 'CANCEL' }).click();
      await expect(dialog).toHaveCount(0);
      expect(await saved(page)).toEqual(before);
      await expect(page.locator(screenSelector)).toBeVisible();
      await expect(page.locator(START)).toHaveCount(0);
      await expect(button).toBeVisible();
      if (which === 'outside') await expect(page.locator('[data-action="back"]')).toBeVisible();
      expect(await page.locator('[data-item]').count()).toBe(bagBefore);

      // Escape also keeps everything
      await button.click();
      await expect(dialog).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      expect(await saved(page)).toEqual(before);

      // confirm: fresh game on the start screen
      await button.click();
      await dialog.getByRole('button', { name: 'START OVER' }).click();
      await expect(dialog).toHaveCount(0);
      await expect(page.locator(START)).toBeVisible({ timeout: 10000 });
      await expect(page.getByRole('button', { name: /start adventure/i })).toBeVisible();
      await expect(page.locator(ROOM)).toHaveCount(0);
      await expect(page.locator(GARDEN)).toHaveCount(0);
      await expect(page.locator(BUTTON)).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Open inventory' })).toHaveCount(0);
      const after = await saved(page);
      expect(after === null || after.started === false).toBe(true);
      if (after) {
        expect(after.inventory).toEqual([]);
        expect(after.journal).toEqual([]);
        expect(after.looted).toEqual([]);
      }

      // reload: still fresh
      await page.reload();
      await expect(page.locator(START)).toBeVisible({ timeout: 15000 });
      await expect(page.locator(ROOM)).toHaveCount(0);
      await expect(page.locator(GARDEN)).toHaveCount(0);
      const reloaded = await saved(page);
      expect(reloaded === null || reloaded.started === false).toBe(true);
      if (reloaded) expect(reloaded.inventory).toEqual([]);
    });
  }

  test('a new adventure after START OVER begins with an empty bag', async ({ page }) => {
    test.setTimeout(90000);
    await gotoScreen(page, 'room');
    await page.locator(BUTTON).click();
    await page.locator(DIALOG).getByRole('button', { name: 'START OVER' }).click();
    await expect(page.locator(START)).toBeVisible({ timeout: 10000 });
    await page.getByRole('button', { name: /start adventure/i }).click();
    await expect(page.locator(ROOM_CANVAS)).toBeVisible({ timeout: 15000 });
    await page.getByRole('button', { name: 'Open inventory' }).click();
    await expect(page.locator('[data-inventory]')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('[data-inventory] [data-item]')).toHaveCount(0);
    expect((await saved(page))?.journal ?? []).not.toContain('Stepped outside');
  });
});
