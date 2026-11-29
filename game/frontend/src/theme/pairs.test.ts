import { describe, expect, it } from 'vitest';
import { themePairs, pairsBelowContrast } from './pairs';
import { palette, surfaceColors } from './tokens';
import { contrastRatio } from './contrast';
import { themeVariables } from './cssVariables';

describe('themePairs covers every surface text pair', () => {
  it('lists the original surface pairs', () => {
    expect(themePairs.map((pair) => pair.id)).toEqual(expect.arrayContaining([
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
    ]));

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

describe('intro pairs spec ids', () => {
  const introIds = ['intro-body', 'intro-title', 'intro-begin'];

  it('intro pairs meet 4.5:1', () => {
    for (const id of introIds) {
      const pair = themePairs.find((p) => p.id === id);
      expect(pair, `${id} is registered`).toBeDefined();
      const surface = surfaceColors[pair!.surface] as Record<string, string>;
      const text = surface[pair!.text] ?? pair!.text;
      const background = surface[pair!.background] ?? pair!.background;
      expect(contrastRatio(text, background), id).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('intro pair below 4.5 fails', () => {
    expect(contrastRatio('#777777', '#888888')).toBeLessThan(4.5);
  });

  it('each asserted intro pair is registered in themePairs', () => {
    expect(themePairs.map((p) => p.id)).toEqual(expect.arrayContaining(introIds));
  });
});

describe('intro pairs contrast', () => {
  for (const id of ['intro-body', 'intro-title', 'begin-label']) {
    it(`${id} is registered and reaches 4.5:1`, () => {
      const pair = themePairs.find((p) => p.id === id);
      expect(pair, `${id} is registered in themePairs`).toBeDefined();
      const surface = surfaceColors[pair!.surface] as Record<string, string>;
      const text = surface[pair!.text] ?? pair!.text;
      const background = surface[pair!.background] ?? pair!.background;
      expect(contrastRatio(text, background)).toBeGreaterThanOrEqual(4.5);
    });
  }
});

function assertContrastAtLeast45(text: string, background: string): void {
  const ratio = contrastRatio(text, background);
  if (ratio < 4.5) throw new Error(`contrast ${ratio.toFixed(2)} is below 4.5:1`);
}

describe('REQ-008 intro pairs', () => {
  it('intro pairs are registered and meet 4.5:1', () => {
    for (const id of ['intro.body', 'intro.title', 'intro.begin']) {
      const pair = themePairs.find((p) => p.id === id);
      expect(pair, `${id} is registered in themePairs`).toBeDefined();
      const surface = surfaceColors[pair!.surface] as Record<string, string>;
      const text = surface[pair!.text] ?? pair!.text;
      const background = surface[pair!.background] ?? pair!.background;
      expect(contrastRatio(text, background), id).toBeGreaterThanOrEqual(4.5);
      expect(() => assertContrastAtLeast45(text, background)).not.toThrow();
    }
  });

  it('a pair below 4.5:1 fails the contrast check', () => {
    expect(contrastRatio('#888888', '#ffffff')).toBeLessThan(4.5);
    expect(() => assertContrastAtLeast45('#888888', '#ffffff')).toThrow();
  });
});

describe('REQ-009 intro pairs asserted per pair', () => {
  const INTRO_TITLE_PAIR_ID = 'intro-title';
  const INTRO_BEGIN_PAIR_ID = 'begin-label';

  function resolvedRatio(id: string): number {
    const pair = themePairs.find((p) => p.id === id);
    expect(pair, `${id} is registered in themePairs`).toBeDefined();
    const surface = surfaceColors[pair!.surface] as Record<string, string>;
    return contrastRatio(surface[pair!.text] ?? pair!.text, surface[pair!.background] ?? pair!.background);
  }

  it('registers the intro title pair with contrastRatio of at least 4.5', () => {
    expect(resolvedRatio(INTRO_TITLE_PAIR_ID)).toBeGreaterThanOrEqual(4.5);
  });

  it('registers the BEGIN label pair with contrastRatio of at least 4.5', () => {
    expect(resolvedRatio(INTRO_BEGIN_PAIR_ID)).toBeGreaterThanOrEqual(4.5);
  });

  it('pairsBelowContrast flags a text/background pair under 4.5', () => {
    expect(
      pairsBelowContrast([{ id: 'low', surface: 'intro', text: '#888888', background: '#ffffff' }]),
    ).toEqual(['low']);
    expect(pairsBelowContrast(themePairs)).toEqual([]);
  });
});

describe('body text pairs', () => {
  it('themePairs registers dialogue-text-on-card and speaker-name-on-background and pairsBelowContrast returns []', () => {
    // Given the registered theme pairs, when the body text pairs are looked up, then both exist and none is below 4.5:1.
    const ids = ['dialogue-text-on-card', 'speaker-name-on-background'];
    for (const id of ids) {
      expect(themePairs.find((p) => p.id === id), `${id} is registered in themePairs`).toBeDefined();
    }
    expect(pairsBelowContrast(themePairs)).toEqual([]);
  });
});
