import { test, expect, type Page } from '@playwright/test';
import { VIEWPORTS } from './viewports';
import { findHorizontalOverflow, findOverlaps } from './geometry';

// Markup contract for the dialogue panel (inside [data-region="dialogue"] on the start screen):
//   [data-dialogue]            the framed panel (navy #1B2B38, wooden border, z-index L30)
//   [data-dialogue-portrait]   1:1 square portrait of the boy, on the left
//   [data-dialogue-text]       scroll region (overflow-y: auto) with the typed text (textContent
//                              holds only the letters revealed so far)
// The text under test comes from the `dialogue` query parameter (default: the boy's three lines).
// Other regions: [data-region="scene"], [data-region="button"].
const PANEL = '[data-dialogue]';
const PORTRAIT = '[data-dialogue-portrait]';
const TEXT = '[data-dialogue-text]';
const SCENE = '[data-region="scene"]';
const BUTTON = '[data-region="button"]';

const NORMAL =
  'HELLO, I AM THE BOY. I FOUND A TINY SEED. WILL YOU HELP ME GROW A WORLD?';
const LONG =
  Array.from({ length: 60 }, (_, i) => `LINE ${i} OF A VERY LONG TALE ABOUT A BOY AND A SEED.`).join(' ') +
  ' ' + 'SUPERCALIFRAGILISTIC'.repeat(8);

const cases = VIEWPORTS.flatMap((v) => [
  { name: v.name, orientation: 'portrait', w: Math.min(v.width, v.height), h: Math.max(v.width, v.height) },
  { name: v.name, orientation: 'landscape', w: Math.max(v.width, v.height), h: Math.min(v.width, v.height) },
]);

async function open(page: Page, text: string) {
  await page.goto(`/?dialogue=${encodeURIComponent(text)}`);
  await expect(page.locator(PANEL)).toBeVisible();
}

const shown = (page: Page) => page.locator(TEXT).evaluate((el) => (el.textContent ?? '').trim().length);

test.describe('typewriter behaviour', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('text types out letter by letter at 16px or larger', async ({ page }) => {
    await open(page, NORMAL);
    const size = await page.locator(TEXT).evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(size).toBeGreaterThanOrEqual(16);

    const first = await shown(page);
    expect(first).toBeLessThan(NORMAL.length);
    await expect.poll(() => shown(page)).toBeGreaterThan(first);
    await expect.poll(() => shown(page), { timeout: 15_000 }).toBe(NORMAL.length);
  });

  test('text is ALL CAPS, left aligned, off-white on navy', async ({ page }) => {
    await open(page, NORMAL);
    const s = await page.evaluate(
      ([t, p]) => {
        const text = getComputedStyle(document.querySelector(t)!);
        const panel = getComputedStyle(document.querySelector(p)!);
        return { tt: text.textTransform, ta: text.textAlign, color: text.color, bg: panel.backgroundColor };
      },
      [TEXT, PANEL],
    );
    expect(s.tt).toBe('uppercase');
    expect(['left', 'start']).toContain(s.ta);
    expect(s.color).toBe('rgb(244, 241, 234)');
    expect(s.bg).toBe('rgb(27, 43, 56)');
  });

  test('portrait is square and left of the text', async ({ page }) => {
    await open(page, NORMAL);
    const p = (await page.locator(PORTRAIT).boundingBox())!;
    const t = (await page.locator(TEXT).boundingBox())!;
    expect(Math.abs(p.width - p.height)).toBeLessThanOrEqual(1);
    expect(p.x + p.width).toBeLessThanOrEqual(t.x + 0.5);
  });

  test('a click shows the whole text at once', async ({ page }) => {
    await open(page, NORMAL);
    expect(await shown(page)).toBeLessThan(NORMAL.length);
    await page.locator(PANEL).click();
    await expect(page.locator(TEXT)).toHaveText(NORMAL);
  });

  test('a tap shows the whole text at once', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const page = await ctx.newPage();
    await open(page, NORMAL);
    await page.locator(PANEL).tap();
    await expect(page.locator(TEXT)).toHaveText(NORMAL);
    await ctx.close();
  });

  test('a key press shows the whole text at once', async ({ page }) => {
    await open(page, NORMAL);
    await page.keyboard.press('Space');
    await expect(page.locator(TEXT)).toHaveText(NORMAL);
  });

  test('a skip does not trigger actions behind the panel', async ({ page }) => {
    await open(page, NORMAL);
    const before = page.url();
    await page.locator(PANEL).click();
    await expect(page.locator(TEXT)).toHaveText(NORMAL);
    expect(page.url()).toBe(before);
    // the skip click was consumed: the action zone button is not activated or focused by it
    const focused = await page.evaluate(() => document.activeElement?.closest('[data-region="button"]') !== null);
    expect(focused).toBe(false);
  });

  test('reduced motion shows the full text immediately', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, NORMAL);
    await expect(page.locator(TEXT)).toHaveText(NORMAL, { timeout: 500 });
  });
});

test.describe('geometry', () => {
  for (const c of cases) {
    for (const [label, text] of [['normal', NORMAL], ['long', LONG]] as const) {
      test(`${c.name} ${c.orientation} ${c.w}x${c.h} ${label}`, async ({ page }, info) => {
        await page.setViewportSize({ width: c.w, height: c.h });
        await open(page, text);
        await page.locator(PANEL).click(); // reveal everything: worst case for layout
        await expect(page.locator(TEXT)).toHaveText(text);

        // no horizontal overflow
        const sizes = await page.evaluate(() => ({
          sw: document.documentElement.scrollWidth,
          cw: document.documentElement.clientWidth,
        }));
        expect(sizes.sw).toBe(sizes.cw);
        const overflow = await findHorizontalOverflow(page);
        expect(overflow.documentOverflow).toBe(false);
        const textOverflow = await page.locator(TEXT).evaluate((el) => el.scrollWidth <= el.clientWidth);
        expect(textOverflow).toBe(true);

        // no overlap between the panel's parts and the other regions
        expect(await findOverlaps(page, [PORTRAIT, TEXT, SCENE, BUTTON])).toEqual([]);
        expect(await findOverlaps(page, [PANEL, SCENE, BUTTON])).toEqual([]);

        // everything stays on screen
        for (const sel of [PANEL, PORTRAIT, SCENE, BUTTON]) {
          const b = (await page.locator(sel).first().boundingBox())!;
          expect(b, sel).not.toBeNull();
          expect(b.x, sel).toBeGreaterThanOrEqual(-0.5);
          expect(b.y, sel).toBeGreaterThanOrEqual(-0.5);
          expect(b.x + b.width, sel).toBeLessThanOrEqual(c.w + 0.5);
          expect(b.y + b.height, sel).toBeLessThanOrEqual(c.h + 0.5);
        }

        await page.screenshot({
          path: info.outputPath(`dialogue-${label}-${c.name}-${c.orientation}-${c.w}x${c.h}.png`),
        });
      });
    }
  }
});

test.describe('long text scrolls inside the panel', () => {
  for (const c of cases) {
    test(`${c.name} ${c.orientation} ${c.w}x${c.h}`, async ({ page }) => {
      await page.setViewportSize({ width: c.w, height: c.h });
      await open(page, LONG);
      await page.locator(PANEL).click();
      await expect(page.locator(TEXT)).toHaveText(LONG);

      const regionsBefore = await Promise.all([SCENE, BUTTON, PORTRAIT].map((s) => page.locator(s).boundingBox()));

      const m = await page.locator(TEXT).evaluate((el) => ({
        overflowY: getComputedStyle(el).overflowY,
        sh: el.scrollHeight,
        ch: el.clientHeight,
      }));
      expect(['auto', 'scroll']).toContain(m.overflowY);
      expect(m.sh).toBeGreaterThan(m.ch); // long text does not grow the panel, it scrolls

      // scrolling the text moves only the text
      await page.locator(TEXT).evaluate((el) => (el.scrollTop = el.scrollHeight));
      expect(await page.locator(TEXT).evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
      const page_ = await page.evaluate(() => ({
        y: window.scrollY,
        sh: document.documentElement.scrollHeight,
        ch: document.documentElement.clientHeight,
      }));
      expect(page_.y).toBe(0);
      expect(page_.sh).toBeLessThanOrEqual(page_.ch);

      const regionsAfter = await Promise.all([SCENE, BUTTON, PORTRAIT].map((s) => page.locator(s).boundingBox()));
      expect(regionsAfter).toEqual(regionsBefore);

      // the panel itself stays inside the viewport
      const panel = (await page.locator(PANEL).boundingBox())!;
      expect(panel.y + panel.height).toBeLessThanOrEqual(c.h + 0.5);
      expect(panel.x + panel.width).toBeLessThanOrEqual(c.w + 0.5);
    });
  }
});
