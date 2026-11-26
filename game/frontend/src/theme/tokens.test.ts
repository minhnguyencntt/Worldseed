import { describe, expect, it } from 'vitest';
import { surfaceColors } from './tokens';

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

  it('holds the agreed text and background values', () => {
    expect(surfaceColors.intro).toEqual({
      text: '#F5F1E6',
      textMuted: '#B8B2A0',
      background: '#1B1B2F',
    });
    expect(surfaceColors.header).toEqual({
      text: '#F5F1E6',
      textAccent: '#FFD166',
      background: '#22223A',
    });
    expect(surfaceColors.storyPanel).toEqual({
      text: '#F5F1E6',
      textMuted: '#B8B2A0',
      background: '#2A2440',
    });
    expect(surfaceColors.objectOverlay).toEqual({
      text: '#F5F1E6',
      textAccent: '#FFD166',
      background: '#101820',
    });
  });
});
