import { test, expect } from '@playwright/test';

for (const [width, height] of [[1366, 768], [1920, 1080]]) {
  test.describe(`start hero at ${width}x${height}`, () => {
    test.use({ viewport: { width, height } });

    test('hero art fills its frame, crisp', async ({ page }) => {
      await page.goto('/');
      await expect(page.locator('[data-hero-scene]')).toBeVisible();
      const g = await page.evaluate(() => {
        const h = document.querySelector('[data-hero-scene]') as HTMLElement;
        const f = document.querySelector('[data-scene-frame]')!.getBoundingClientRect();
        const r = h.getBoundingClientRect();
        const doc = document.documentElement;
        return {
          w: r.width, h: r.height, fw: f.width, fh: f.height,
          rendering: getComputedStyle(h).imageRendering,
          overflow: doc.scrollWidth - doc.clientWidth,
        };
      });
      expect(g.w).toBeGreaterThanOrEqual(g.fw * 0.85);
      expect(g.h).toBeGreaterThanOrEqual(g.fh * 0.85);
      expect(g.w).toBeLessThanOrEqual(g.fw + 1);
      expect(g.h).toBeLessThanOrEqual(g.fh + 1);
      expect(g.rendering).toMatch(/pixelated|crisp-edges/);
      expect(g.overflow).toBeLessThanOrEqual(0);
    });
  });
}
