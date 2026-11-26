import { describe, expect, it } from 'vitest';
import { themePairs } from './pairs';
import { surfaceColors } from './tokens';

describe('themePairs covers every surface text pair', () => {
  it('lists the eight surface pairs', () => {
    expect(themePairs.map((pair) => pair.id)).toEqual([
      'intro.text',
      'intro.textMuted',
      'header.text',
      'header.textAccent',
      'storyPanel.text',
      'storyPanel.textMuted',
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
