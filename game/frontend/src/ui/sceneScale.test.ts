import { describe, expect, it } from 'vitest';
import { getSceneSize } from './sceneScale';

describe('getSceneSize', () => {
  it.each([
    [320, 180, 320, 180],
    [640, 360, 640, 360],
    [960, 540, 960, 540],
    [1920, 1080, 1920, 1080],
  ])('exact multiple %ix%i -> %ix%i', (w, h, ew, eh) => {
    expect(getSceneSize(w, h)).toEqual({ width: ew, height: eh });
  });

  it.each([
    [639, 359, 320, 180],
    [700, 500, 640, 360],
    [1366, 768, 1280, 720],
    [390, 844, 320, 180],
    [768, 1024, 640, 360],
    [1000, 400, 640, 360],
  ])('in-between %ix%i -> %ix%i', (w, h, ew, eh) => {
    expect(getSceneSize(w, h)).toEqual({ width: ew, height: eh });
  });

  it('is limited by height when the region is wide but short', () => {
    expect(getSceneSize(1200, 400)).toEqual({ width: 640, height: 360 });
    expect(getSceneSize(844, 390)).toEqual({ width: 640, height: 360 });
  });

  it('fits a region at least 320 wide but shorter than 180 at 16:9', () => {
    const { width, height } = getSceneSize(800, 90);
    expect(height).toBeLessThanOrEqual(90);
    expect(width).toBeLessThanOrEqual(800);
    expect(width).toBe(160);
    expect(height).toBe(90);
  });

  it('fits a region narrower than 320 by width at 16:9, rounded down', () => {
    const { width, height } = getSceneSize(300, 568);
    expect(width).toBeLessThanOrEqual(300);
    expect(height).toBeLessThanOrEqual(568);
    expect(width).toBe(300);
    expect(height).toBe(168);
  });

  it('rounds down so a small region never overflows', () => {
    for (const [w, h] of [[301, 1000], [319, 179], [250, 100], [101, 57], [1000, 101]]) {
      const s = getSceneSize(w, h);
      expect(s.width).toBeLessThanOrEqual(w);
      expect(s.height).toBeLessThanOrEqual(h);
      expect(Math.abs(s.width / s.height - 16 / 9)).toBeLessThan(0.1);
    }
  });

  it('uses whole multiples of 320 with exact 16:9 and no overflow when one fits', () => {
    for (let w = 320; w <= 2000; w += 37) {
      for (let h = 180; h <= 1200; h += 41) {
        const s = getSceneSize(w, h);
        expect(s.width % 320).toBe(0);
        expect(s.width * 9).toBe(s.height * 16);
        expect(s.width).toBeLessThanOrEqual(w);
        expect(s.height).toBeLessThanOrEqual(h);
        // largest multiple: the next one would overflow
        expect(s.width + 320 > w || s.height + 180 > h).toBe(true);
      }
    }
  });

  it('returns zero size for zero or negative regions', () => {
    expect(getSceneSize(0, 0)).toEqual({ width: 0, height: 0 });
    expect(getSceneSize(0, 500)).toEqual({ width: 0, height: 0 });
    expect(getSceneSize(500, 0)).toEqual({ width: 0, height: 0 });
    expect(getSceneSize(-10, -10)).toEqual({ width: 0, height: 0 });
  });

  it('handles tiny regions without overflow or NaN', () => {
    const s = getSceneSize(1, 1);
    expect(Number.isFinite(s.width)).toBe(true);
    expect(Number.isFinite(s.height)).toBe(true);
    expect(s.width).toBeLessThanOrEqual(1);
    expect(s.height).toBeLessThanOrEqual(1);
  });
});
