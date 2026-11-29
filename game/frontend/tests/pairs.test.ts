import { describe, expect, it } from 'vitest';
import { pairsBelowContrast, themePairs } from '../src/theme/pairs';

describe('theme pairs for the Begin screen', () => {
  it('test intro text pairs reach 4.5:1', () => {
    // Given the intro body text pairs, when contrast is checked at 4.5:1, then no pair id is returned.
    const ids = ['intro-body', 'intro-body-on-panel', 'intro.body'];
    const filtered = themePairs.filter((p) => ids.includes(p.id));
    expect(filtered.map((p) => p.id).sort()).toEqual([...ids].sort());
    expect(pairsBelowContrast(filtered)).toEqual([]);
  });
});
