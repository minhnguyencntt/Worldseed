import { describe, expect, it } from 'vitest';
import * as theme from './index';

describe('theme barrel', () => {
  it('re-exports surfaceColors, themePairs and fonts', () => {
    expect(typeof theme.surfaceColors).toBe('object');
    expect(typeof theme.themePairs).toBe('object');
    expect(typeof theme.fonts).toBe('object');
  });
});
