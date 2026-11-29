import { afterEach, describe, expect, it, vi } from 'vitest';
import { fonts, fontSizes, fontGrid, fontFaceCss } from './fonts';
import { loadFonts } from './loadFonts';

describe('fonts exports Press Start 2P and VT323', () => {
  it('exports Press Start 2P and VT323 as the only font families', () => {
    expect(Object.keys(fonts)).toEqual(['display', 'body']);
    expect(fonts.display.split(',')[0].trim()).toBe("'Press Start 2P'");
    expect(fonts.body.split(',')[0].trim()).toBe("'VT323'");
  });

  it('every size token is a multiple of its grid', () => {
    for (const family of ['display', 'body'] as const) {
      for (const size of Object.values(fontSizes[family])) {
        expect(size % fontGrid[family]).toBe(0);
      }
    }
    expect(fontFaceCss).not.toMatch(/https?:/);
    expect(fontFaceCss).toMatch(/Press Start 2P/);
    expect(fontFaceCss).toMatch(/VT323/);
  });

  describe('loadFonts', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('loadFonts loads both families', async () => {
      const load = vi.fn().mockResolvedValue([]);
      Object.defineProperty(document, 'fonts', { value: { load }, configurable: true });
      await loadFonts();
      expect(load).toHaveBeenCalledWith('16px "Press Start 2P"');
      expect(load).toHaveBeenCalledWith('16px VT323');
    });
  });
});
