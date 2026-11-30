import { test, expect, type Response } from '@playwright/test';

// Contract: title, tagline and dialogue use the bundled pixel font declared in
// tokens.css (@font-face -> pixel.woff2) and exposed as --font-pixel.
// Dialogue text is at least 16px.
const TITLE = 'h1[data-title]';
const TAGLINE = '[data-tagline]';
const DIALOGUE = '[data-dialogue-text]';

const SIZES = [
  { name: 'small-mobile', width: 320, height: 568 },
  { name: 'standard-mobile', width: 375, height: 667 },
  { name: 'modern-mobile', width: 390, height: 844 },
  { name: 'desktop', width: 1366, height: 768 },
];

for (const vp of SIZES) {
  test.describe(`pixel font @ ${vp.name} ${vp.width}x${vp.height}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('title, tagline and dialogue use the bundled pixel font', async ({ page }) => {
      const fontResponses: Response[] = [];
      page.on('response', (r) => {
        if (/pixel[^/]*\.woff2(\?|$)/.test(r.url())) fontResponses.push(r);
      });

      await page.goto('/');
      await expect(page.locator(TITLE)).toBeVisible();
      await expect(page.locator(TAGLINE)).toBeVisible();
      await expect(page.locator(DIALOGUE)).toBeAttached();
      await page.evaluate(() => document.fonts.ready);

      // the font file was requested and served
      expect(fontResponses.length, 'a network request for pixel.woff2').toBeGreaterThan(0);
      expect(fontResponses[0].status()).toBe(200);
      for (const r of fontResponses) {
        expect(new URL(r.url()).origin).toBe(new URL(page.url()).origin);
      }

      // centralized token
      const token = await page.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue('--font-pixel').trim(),
      );
      expect(token.length, '--font-pixel token defined').toBeGreaterThan(0);

      const info = await page.evaluate(
        ({ sels }) =>
          sels.map((s) => {
            const el = document.querySelector(s) as HTMLElement;
            const cs = getComputedStyle(el);
            return { sel: s, family: cs.fontFamily, size: parseFloat(cs.fontSize) };
          }),
        { sels: [TITLE, TAGLINE, DIALOGUE] },
      );

      const loaded = await page.evaluate(() =>
        [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/["']/g, '')),
      );

      for (const i of info) {
        const first = i.family.split(',')[0].trim().replace(/["']/g, '');
        expect(first, `${i.sel} first font family`).toMatch(/pixel/i);
        expect(token, `${i.sel} family comes from --font-pixel`).toContain(first);
        expect(loaded, `${i.sel} font face loaded`).toContain(first);
        const ok = await page.evaluate((f) => document.fonts.check(`16px "${f}"`), first);
        expect(ok, `document.fonts.check for ${first}`).toBe(true);
      }

      const dialogue = info.find((i) => i.sel === DIALOGUE)!;
      expect(dialogue.size).toBeGreaterThanOrEqual(16);
    });

    test('no horizontal overflow with the pixel font', async ({ page }) => {
      await page.goto('/');
      await expect(page.locator(TITLE)).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const m = await page.evaluate(() => ({
        sw: document.documentElement.scrollWidth,
        cw: document.documentElement.clientWidth,
      }));
      expect(m.sw).toBeLessThanOrEqual(m.cw);
    });
  });
}
