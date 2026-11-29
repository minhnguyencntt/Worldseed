import { describe, expect, it } from 'vitest';
import { pairsBelowContrast, themePairs } from '../src/theme/pairs';

const VIEWPORTS = [
  { width: 375, height: 812 },
  { width: 1440, height: 900 },
];

function listedPairs() {
  return themePairs.filter((p) => /^header[.-]|^dialogue-text-on-card$|^speaker-name-on-background$|journal/i.test(p.id));
}

describe('listed theme pairs', () => {
  it('listed_pairs_reach_4_5: header, dialogue, speaker and journal pairs are >= 4.5:1 at 375x812 and 1440x900', () => {
    for (const vp of VIEWPORTS) {
      // Given the listed pairs at this viewport
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: vp.width });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: vp.height });
      const pairs = listedPairs();
      const ids = pairs.map((p) => p.id);
      // Then every family is present
      expect(ids.some((id) => id.startsWith('header'))).toBe(true);
      expect(ids).toContain('dialogue-text-on-card');
      expect(ids).toContain('speaker-name-on-background');
      expect(ids.some((id) => /journal/i.test(id))).toBe(true);
      // And none is below 4.5:1
      expect(pairsBelowContrast(pairs)).toEqual([]);
    }
  });
});
