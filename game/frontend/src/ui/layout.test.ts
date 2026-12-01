import { describe, expect, it } from 'vitest';
import { getLayout } from './layout';

describe('getLayout', () => {
  it.each([
    [320, 568, 'compact', 'stacked'],
    [844, 390, 'expanded', 'split'],
    [768, 1024, 'medium', 'stacked'],
    [1366, 768, 'large', 'split'],
  ])('%ix%i -> %s, %s', (w, h, breakpoint, mode) => {
    expect(getLayout(w, h)).toEqual({ breakpoint, mode });
  });

  it.each([
    [599, 'compact'],
    [600, 'medium'],
    [839, 'medium'],
    [840, 'expanded'],
    [1199, 'expanded'],
    [1200, 'large'],
    [1599, 'large'],
    [1600, 'xlarge'],
  ])('width %i is %s', (w, breakpoint) => {
    expect(getLayout(w, 700).breakpoint).toBe(breakpoint);
  });

  it('chooses the mode by orientation, not by width', () => {
    expect(getLayout(1700, 2000).mode).toBe('stacked');
    expect(getLayout(500, 300).mode).toBe('split');
  });

  it('treats a square viewport as stacked (documented decision)', () => {
    expect(getLayout(800, 800).mode).toBe('stacked');
  });
});
