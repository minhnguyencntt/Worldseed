import { describe, expect, it } from 'vitest';
import { palette, surfaceColors } from './tokens';

describe('surfaceColors', () => {
  it('exposes intro, header, storyPanel and objectOverlay', () => {
    expect(Object.keys(surfaceColors)).toEqual(['intro', 'header', 'storyPanel', 'objectOverlay']);

    for (const [name, surface] of Object.entries(surfaceColors)) {
      expect(surface, `${name} has a background key`).toHaveProperty('background');
      const hasText =
        'text' in surface || 'textMuted' in surface || 'textAccent' in surface;
      expect(hasText, `${name} has at least one text token`).toBe(true);
    }
  });

  it('holds the agreed text and background values from the palette', () => {
    const values = Object.values(palette);
    for (const [name, surface] of Object.entries(surfaceColors)) {
      expect(values, `${name}.background is a palette entry`).toContain(surface.background);
    }
    expect(surfaceColors.intro.text).toBe(palette.cream);
    expect(surfaceColors.header.text).toBe(palette.cream);
    expect(surfaceColors.storyPanel.text).toBe(palette.cream);
    expect(surfaceColors.objectOverlay.text).toBe(palette.cream);
  });

  it('palette has 16-24 distinct colours and feeds surfaces', () => {
    const values = Object.values(palette);
    const size = new Set(values).size;
    expect(size).toBeGreaterThanOrEqual(16);
    expect(size).toBeLessThanOrEqual(24);
    for (const value of values) expect(value).toMatch(/^#[0-9a-fA-F]{6}$/);
    for (const [name, surface] of Object.entries(surfaceColors)) {
      for (const [key, value] of Object.entries(surface)) {
        expect(values, `${name}.${key} is a palette entry`).toContain(value);
      }
    }
  });
});
