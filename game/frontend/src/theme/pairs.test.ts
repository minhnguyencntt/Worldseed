import { describe, expect, it } from 'vitest';
import { themePairs } from './pairs';
import { palette, surfaceColors } from './tokens';
import { contrastRatio } from './contrast';
import { themeVariables } from './cssVariables';

describe('themePairs covers every surface text pair', () => {
  it('lists the ten surface pairs', () => {
    expect(themePairs.map((pair) => pair.id)).toEqual([
      'intro.text',
      'intro.textMuted',
      'intro-body-on-panel',
      'header.text',
      'header.textAccent',
      'storyPanel.text',
      'storyPanel.textMuted',
      'storyPanel.accentText',
      'objectOverlay.text',
      'objectOverlay.textAccent',
    ]);

    for (const pair of themePairs) {
      const surface = surfaceColors[pair.surface];
      expect(surface, `${pair.id} references an existing surface`).toBeDefined();
      expect(
        typeof (surface as Record<string, unknown>)[pair.text],
        `${pair.id} text token ${pair.text} is a string`,
      ).toBe('string');
      expect(
        typeof surface.background,
        `${pair.id} background token is a string`,
      ).toBe('string');
    }
  });
});

describe('theme colours come from the palette', () => {
  it('every pair reaches 4.5 and themeVariables use palette', () => {
    const values = Object.values(palette);
    for (const pair of themePairs) {
      const surface = surfaceColors[pair.surface] as Record<string, string>;
      const text = surface[pair.text] ?? pair.text;
      const background = surface[pair.background] ?? pair.background;
      expect(values, `${pair.id} text in palette`).toContain(text);
      expect(values, `${pair.id} background in palette`).toContain(background);
      expect(contrastRatio(text, background), pair.id).toBeGreaterThanOrEqual(4.5);
    }
    for (const [name, value] of Object.entries(themeVariables as Record<string, string>)) {
      expect(values, `${name} is a palette entry`).toContain(value);
    }
  });
});
