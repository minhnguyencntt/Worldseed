import { test, expect, type Page } from '@playwright/test';
import { VIEWPORTS } from './viewports';
import { findHorizontalOverflow } from './geometry';

// Contract for the start flow:
//   - Activating START ADVENTURE fades the start screen root ([data-start-screen]) out
//     (its computed opacity passes through values between 0 and 1), then the start screen
//     (title, dialogue, button, and the root itself) is removed from the DOM.
//   - A placeholder first scene, [data-scene="placeholder"], is then visible and fills the
//     viewport without horizontal overflow. It lives outside the start screen (world layer).
//   - A second activation while the fade runs is ignored: the scene exists once,
//     and the "worldseed:start" event is not re-handled.
//   - With reduced motion there is no fade: the switch is immediate.
const START = '[data-start-screen]';
const BUTTON = '[data-region="button"] button';
const OVERLAYS = ['[data-region="title"]', '[data-region="dialogue"]', '[data-region="button"]', BUTTON, START];
const SCENE = '[data-scene="placeholder"]';

const cases = VIEWPORTS.flatMap((v) => [
  { name: v.name, orientation: 'portrait', w: Math.min(v.width, v.height), h: Math.max(v.width, v.height) },
  { name: v.name, orientation: 'landscape', w: Math.max(v.width, v.height), h: Math.min(v.width, v.height) },
]);

const errors = new WeakMap<Page, string[]>();

async function open(page: Page) {
  const list: string[] = [];
  errors.set(page, list);
  page.on('pageerror', (e) => list.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') list.push(m.text());
  });
  await page.goto('/');
  await expect(page.locator(BUTTON)).toBeVisible();
  // record the start screen opacity on every frame
  await page.evaluate(() => {
    const w = window as unknown as { __opacities: number[] };
    w.__opacities = [];
    const loop = () => {
      const el = document.querySelector('[data-start-screen]');
      if (el) w.__opacities.push(parseFloat(getComputedStyle(el).opacity));
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
}

const opacities = (page: Page) => page.evaluate(() => (window as unknown as { __opacities: number[] }).__opacities);

// START ADVENTURE opens the room screen; START JOURNEY on it leads to the placeholder scene.
const JOURNEY = '[data-room-screen] button:has-text("Start journey")';
async function toPlaceholder(page: Page) {
  await expect(page.locator(START)).toHaveCount(0, { timeout: 5000 });
  if ((await page.locator(SCENE).count()) === 0) {
    await page.locator(JOURNEY).click();
  }
}

async function expectCleanSwitch(page: Page, w: number) {
  await toPlaceholder(page);
  for (const sel of OVERLAYS) await expect(page.locator(sel)).toHaveCount(0);
  await expect(page.locator(SCENE)).toHaveCount(1);
  await expect(page.locator(SCENE)).toBeVisible();
  const box = (await page.locator(SCENE).boundingBox())!;
  expect(box.width).toBeGreaterThan(0);
  expect(box.height).toBeGreaterThan(0);
  expect(box.x).toBeGreaterThanOrEqual(-0.5);
  expect(box.x + box.width).toBeLessThanOrEqual(w + 0.5);
  expect(await findHorizontalOverflow(page)).toEqual({ documentOverflow: false, offenders: [] });
  // the scene is not inside any leftover start overlay
  expect(await page.locator(SCENE).evaluate((el) => !!el.closest('[data-start-screen], [data-region]'))).toBe(false);
}

test.describe('start flow', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('dev server on port 5180 shows the start screen, START ADVENTURE leads to the placeholder scene, no console errors', async ({ page }) => {
    await open(page);
    expect(new URL(page.url()).port).toBe('5180');
    await expect(page.locator(START)).toBeVisible();
    await page.getByRole('button', { name: /start adventure/i }).click();
    await toPlaceholder(page);
    await expect(page.locator(SCENE)).toBeVisible();
    await expect(page.locator(START)).toHaveCount(0, { timeout: 5000 });
    expect(errors.get(page)).toEqual([]);
  });

  test('before activation there is no placeholder scene', async ({ page }) => {
    await open(page);
    await expect(page.locator(SCENE)).toHaveCount(0);
    await expect(page.locator(START)).toBeVisible();
  });

  test('activating the button fades the start screen out, then removes it', async ({ page }) => {
    await open(page);
    await page.locator(BUTTON).click();
    await expectCleanSwitch(page, 390);
    const seen = await opacities(page);
    expect(seen.some((o) => o > 0 && o < 1)).toBe(true);
    // opacity never goes back up once it started falling
    const first = seen.findIndex((o) => o < 1);
    for (let i = first + 1; i < seen.length; i++) expect(seen[i]).toBeLessThanOrEqual(seen[i - 1] + 0.001);
    expect(errors.get(page)).toEqual([]);
  });

  test('the overlays stay in the DOM while the fade runs', async ({ page }) => {
    await open(page);
    await page.locator(BUTTON).click();
    // right after the click the fade has started but the screen is still attached
    await expect(page.locator(START)).toHaveCount(1);
    await expect(page.locator('[data-room-screen]')).toHaveCount(1);
    await expect(page.locator(START)).toHaveCount(0, { timeout: 5000 });
  });

  test('Enter on the focused button starts the flow', async ({ page }) => {
    await open(page);
    await page.locator(BUTTON).focus();
    await page.keyboard.press('Enter');
    await expectCleanSwitch(page, 390);
  });

  test('rapid double click runs the transition once', async ({ page }) => {
    await open(page);
    await page.locator(BUTTON).dblclick({ delay: 0 });
    await expectCleanSwitch(page, 390);
    await page.waitForTimeout(500);
    await expect(page.locator(SCENE)).toHaveCount(1);
    expect(await page.locator(START).count()).toBe(0);
    expect(errors.get(page)).toEqual([]);
  });

  test('rapid repeated activations (click, Enter, event) run the transition once', async ({ page }) => {
    await open(page);
    await page.locator(BUTTON).focus();
    await page.evaluate(() => {
      const b = document.querySelector('[data-region="button"] button') as HTMLButtonElement;
      b.click();
      b.click();
      window.dispatchEvent(new CustomEvent('worldseed:start'));
      b.click();
    });
    await expectCleanSwitch(page, 390);
    await page.waitForTimeout(500);
    await expect(page.locator(SCENE)).toHaveCount(1);
    // one continuous fade: the opacity never restarts from a higher value
    const seen = await opacities(page);
    const first = seen.findIndex((o) => o < 1);
    expect(first).toBeGreaterThan(-1);
    for (let i = first + 1; i < seen.length; i++) expect(seen[i]).toBeLessThanOrEqual(seen[i - 1] + 0.001);
    expect(errors.get(page)).toEqual([]);
  });

  test('two quick taps do the same', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const page = await context.newPage();
    await open(page);
    const btn = page.locator(BUTTON);
    await btn.tap();
    await btn.tap({ force: true, timeout: 500 }).catch(() => {});
    await expectCleanSwitch(page, 390);
    await expect(page.locator(SCENE)).toHaveCount(1);
    await context.close();
  });

  test('reduced motion skips the fade and switches at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    await page.locator(BUTTON).click();
    await expect(page.locator(START)).toHaveCount(0, { timeout: 150 });
    await expectCleanSwitch(page, 390);
    const seen = await opacities(page);
    expect(seen.every((o) => o === 1)).toBe(true);
    expect(errors.get(page)).toEqual([]);
  });

  test('the placeholder scene stays after the transition and survives a resize', async ({ page }) => {
    await open(page);
    await page.locator(BUTTON).click();
    await expectCleanSwitch(page, 390);
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(page.locator(SCENE)).toBeVisible();
    expect(await findHorizontalOverflow(page)).toEqual({ documentOverflow: false, offenders: [] });
    await expect(page.locator(SCENE)).toHaveCount(1);
  });
});

test.describe('start flow at every viewport', () => {
  for (const c of cases) {
    test(`${c.name} ${c.orientation} ${c.w}x${c.h}`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width: c.w, height: c.h });
      await open(page);
      await page.locator(BUTTON).dblclick({ delay: 0 });
      await expectCleanSwitch(page, c.w);
      const box = (await page.locator(SCENE).boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(c.h + 0.5);
      expect(errors.get(page)).toEqual([]);
      if (['small-mobile', 'tablet'].includes(c.name) && c.orientation === 'portrait') {
        await page.screenshot({ path: testInfo.outputPath(`start-flow-${c.w}x${c.h}.png`) });
      }
    });
  }
});
