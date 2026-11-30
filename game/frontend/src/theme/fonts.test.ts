import { afterEach, describe, expect, it, vi } from 'vitest';
import { fonts, fontSizes, fontGrid, fontFaceCss } from './fonts';
import { loadFonts } from './loadFonts';

describe('fonts export Press Start 2P and a non-pixel body family', () => {
  it('exports Press Start 2P and a system body family as the only font families', () => {
    expect(Object.keys(fonts)).toEqual(['display', 'body']);
    expect(fonts.display.split(',')[0].trim()).toBe("'Press Start 2P'");
    expect(fonts.body).not.toMatch(/VT323/);
    expect(fonts.body).toMatch(/system-ui/);
  });

  it('every size token is a multiple of its grid', () => {
    for (const family of ['display', 'body'] as const) {
      for (const size of Object.values(fontSizes[family])) {
        expect(size % fontGrid[family]).toBe(0);
      }
    }
    expect(fontFaceCss).not.toMatch(/https?:/);
    expect(fontFaceCss).toMatch(/Press Start 2P/);
    expect(fontFaceCss).not.toMatch(/VT323/);
  });

  it('intro body size is 16px and a multiple of fontGrid', () => {
    const sizes = fontSizes as unknown as Record<string, number>;
    expect(sizes.introBody).toBe(16);
    expect(sizes.introBody % fontGrid.body).toBe(0);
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
      expect(load).not.toHaveBeenCalledWith('16px VT323');
    });
  });
});
