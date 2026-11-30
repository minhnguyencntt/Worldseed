import { test, expect } from '@playwright/test';
import { VIEWPORTS } from './viewports';

test.describe('viewports list', () => {
  test('exports exactly 8 uniquely named profiles with name, width and height', () => {
    expect(VIEWPORTS).toHaveLength(8);
    expect(new Set(VIEWPORTS.map((v) => v.name)).size).toBe(8);
    for (const v of VIEWPORTS) {
      expect(typeof v.name).toBe('string');
      expect(v.name.length).toBeGreaterThan(0);
      expect(Number.isInteger(v.width)).toBe(true);
      expect(Number.isInteger(v.height)).toBe(true);
    }
  });

  test('contains the 7 mandatory sizes', () => {
    const sizes = VIEWPORTS.map((v) => `${v.width}x${v.height}`);
    for (const s of ['320x568', '375x667', '390x844', '430x932', '768x1024', '1366x768', '1920x1080']) {
      expect(sizes).toContain(s);
    }
  });

  test('covers a landscape mobile profile (wider than tall, under 600px tall)', () => {
    expect(VIEWPORTS.some((v) => v.width > v.height && v.height < 600)).toBe(true);
  });

  test('Chromium launches and honours each viewport size', async ({ page }) => {
    for (const v of VIEWPORTS) {
      await page.setViewportSize({ width: v.width, height: v.height });
      const size = await page.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight }));
      expect(size).toEqual({ w: v.width, h: v.height });
    }
  });
});
