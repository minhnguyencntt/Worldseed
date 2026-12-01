import { test, expect, type Page } from '@playwright/test';
import { VIEWPORTS } from './viewports';
import { findHorizontalOverflow, findOverlaps } from './geometry';

// Markup contract for the START ADVENTURE button (inside [data-region="button"] on the start screen):
//   a native <button> with the live text "START ADVENTURE" (rendered upper case),
//   gold fill #E5A93B, highlight border #FFF099, the only primary control in the region.
//   The start action is announced by a CustomEvent named "worldseed:start" dispatched on window,
//   exactly once per click / Enter / Space activation.
const REGION = '[data-region="button"]';
const BUTTON = `${REGION} button`;
const START_EVENT = 'worldseed:start';

const cases = VIEWPORTS.flatMap((v) => [
  { name: v.name, orientation: 'portrait', w: Math.min(v.width, v.height), h: Math.max(v.width, v.height) },
  { name: v.name, orientation: 'landscape', w: Math.max(v.width, v.height), h: Math.min(v.width, v.height) },
]);

async function open(page: Page) {
  await page.goto('/');
  await expect(page.locator(BUTTON)).toBeVisible();
  await page.evaluate((evt) => {
    const w = window as unknown as { __starts: number };
    w.__starts = 0;
    window.addEventListener(evt, () => {
      w.__starts += 1;
    });
  }, START_EVENT);
}

const starts = (page: Page) => page.evaluate(() => (window as unknown as { __starts: number }).__starts);

const look = (page: Page) =>
  page.locator(BUTTON).evaluate((el) => {
    const s = getComputedStyle(el);
    return JSON.stringify({
      bg: s.backgroundColor,
      bgImage: s.backgroundImage,
      color: s.color,
      border: [s.borderTopColor, s.borderTopWidth],
      shadow: s.boxShadow,
      outline: [s.outlineStyle, s.outlineWidth, s.outlineColor],
      transform: s.transform,
      filter: s.filter,
      top: s.translate,
    });
  });

test.describe('button states and actions', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('is a native gold button with the START ADVENTURE label in the pixel font', async ({ page }) => {
    await open(page);
    const info = await page.locator(BUTTON).evaluate((el) => {
      const s = getComputedStyle(el);
      return {
        tag: el.tagName,
        type: (el as HTMLButtonElement).type,
        text: (el.textContent ?? '').trim().toUpperCase(),
        bg: s.backgroundColor,
        border: s.borderTopColor,
        font: s.fontFamily,
        count: document.querySelectorAll('[data-region="button"] button').length,
        others: document.querySelectorAll('[data-region="button"] :is(button, a, input, select, textarea)').length,
      };
    });
    expect(info.tag).toBe('BUTTON');
    expect(info.text).toBe('START ADVENTURE');
    expect(info.bg).toBe('rgb(229, 169, 59)');
    expect(info.border).toBe('rgb(255, 240, 153)');
    expect(info.font).toMatch(/press start 2p|pixel/i);
    expect(info.count).toBe(1);
    expect(info.others).toBe(1);
  });

  test('is at least 44x44px', async ({ page }) => {
    await open(page);
    const box = (await page.locator(BUTTON).boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  });

  test('hover changes its look', async ({ page }) => {
    await open(page);
    const before = await look(page);
    await page.locator(BUTTON).hover();
    await expect.poll(() => look(page)).not.toBe(before);
  });

  test('pressed changes its look and differs from hover', async ({ page }) => {
    await open(page);
    await page.locator(BUTTON).hover();
    await page.waitForTimeout(500);
    const hovered = await look(page);
    await page.mouse.down();
    await expect.poll(() => look(page)).not.toBe(hovered);
    await page.mouse.up();
    // release outside so the click does not fire for this test
    await page.mouse.move(0, 0);
  });

  test('keyboard focus shows a visible change', async ({ page }) => {
    await open(page);
    const before = await look(page);
    await page.keyboard.press('Tab');
    await expect(page.locator(BUTTON)).toBeFocused();
    await expect.poll(() => look(page)).not.toBe(before);
    const outline = await page.locator(BUTTON).evaluate((el) => {
      const s = getComputedStyle(el);
      return { style: s.outlineStyle, width: parseFloat(s.outlineWidth), shadow: s.boxShadow };
    });
    // a focus ring: a visible outline, or a replacement box-shadow
    expect(outline.style !== 'none' && outline.width > 0 || outline.shadow !== 'none').toBe(true);
  });

  test('a click fires the start action once', async ({ page }) => {
    await open(page);
    await page.locator(BUTTON).click();
    await page.waitForTimeout(300);
    expect(await starts(page)).toBe(1);
  });

  test('Enter on the focused button fires the start action once', async ({ page }) => {
    await open(page);
    await page.locator(BUTTON).focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    expect(await starts(page)).toBe(1);
  });

  test('Space on the focused button fires the start action once', async ({ page }) => {
    await open(page);
    await page.locator(BUTTON).focus();
    await page.keyboard.press('Space');
    await page.waitForTimeout(300);
    expect(await starts(page)).toBe(1);
  });

  test('reduced motion still changes the look on hover', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    const before = await look(page);
    await page.locator(BUTTON).hover();
    await expect.poll(() => look(page)).not.toBe(before);
  });
});

test.describe('uppercase label with readable accessible name', () => {
  const sizes = [
    { w: 320, h: 568 },
    { w: 375, h: 667 },
    { w: 390, h: 844 },
    { w: 768, h: 1024 },
    { w: 1366, h: 768 },
  ];
  for (const s of sizes) {
    test(`label ${s.w}x${s.h}`, async ({ page }) => {
      await page.setViewportSize({ width: s.w, height: s.h });
      await open(page);
      const button = page.getByRole('button', { name: 'Start adventure', exact: true });
      await expect(button).toHaveCount(1);
      await expect(button).toBeVisible();

      const info = await button.evaluate((el) => ({
        inner: (el as HTMLElement).innerText,
        sw: el.scrollWidth,
        cw: el.clientWidth,
        sh: el.scrollHeight,
        ch: el.clientHeight,
      }));
      expect(info.inner.trim()).toBe('START ADVENTURE');
      expect(info.inner.includes('\n')).toBe(false);
      expect(info.sw).toBeLessThanOrEqual(info.cw + 1);
      expect(info.sh).toBeLessThanOrEqual(info.ch + 1);

      const box = (await button.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(s.w + 0.5);
      expect(box.y + box.height).toBeLessThanOrEqual(s.h + 0.5);
      expect(await findHorizontalOverflow(page)).toEqual({ documentOverflow: false, offenders: [] });
    });
  }
});

test.describe('button layout at every viewport', () => {
  for (const c of cases) {
    test(`${c.name} ${c.orientation} ${c.w}x${c.h}`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width: c.w, height: c.h });
      await open(page);
      const box = (await page.locator(BUTTON).boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);

      // the whole button is on screen
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(c.w + 0.5);
      expect(box.y + box.height).toBeLessThanOrEqual(c.h + 0.5);

      // the label is not clipped or wrapped
      const label = await page.locator(BUTTON).evaluate((el) => ({
        sw: el.scrollWidth,
        cw: el.clientWidth,
        sh: el.scrollHeight,
        ch: el.clientHeight,
        lineHeight: parseFloat(getComputedStyle(el).lineHeight) || 0,
        fontSize: parseFloat(getComputedStyle(el).fontSize),
      }));
      expect(label.sw).toBeLessThanOrEqual(label.cw + 1);
      expect(label.sh).toBeLessThanOrEqual(label.ch + 1);
      expect(label.fontSize).toBeGreaterThanOrEqual(14);

      expect(await findHorizontalOverflow(page)).toEqual({ documentOverflow: false, offenders: [] });

      // button does not overlap the dialogue or title regions
      const overlaps = await findOverlaps(page, [
        '[data-region="title"]',
        '[data-region="dialogue"]',
        BUTTON,
      ]);
      expect(overlaps).toEqual([]);

      // the button is reachable without scrolling the page
      await page.locator(BUTTON).click();
      expect(await starts(page)).toBe(1);

      if (['small-mobile', 'tablet', 'large-desktop'].includes(c.name) && c.orientation === 'portrait') {
        await page.screenshot({ path: testInfo.outputPath(`button-${c.w}x${c.h}.png`) });
      }
      if (c.name === 'desktop' && c.orientation === 'landscape') {
        await page.screenshot({ path: testInfo.outputPath(`button-${c.w}x${c.h}.png`) });
      }
    });
  }
});
