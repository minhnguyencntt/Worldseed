import { describe, it, expect } from 'vitest';
import { revealCount, skipCount, visibleText, isComplete, MS_PER_CHAR } from './typewriter';

// Contract for typewriter.ts (pure, no DOM):
//   MS_PER_CHAR: number > 0
//   revealCount(text, elapsedMs, opts?: { reducedMotion?: boolean }): number of characters shown
//   skipCount(text): number of characters shown after a skip (the whole text)
//   visibleText(text, count): text.slice(0, clamped count)
//   isComplete(text, count): true when count >= text.length

const TEXT = 'HELLO TRAVELER';

describe('typewriter: progress over time', () => {
  it('starts with nothing shown', () => {
    expect(revealCount(TEXT, 0)).toBe(0);
  });

  it('reveals one more letter per MS_PER_CHAR', () => {
    expect(MS_PER_CHAR).toBeGreaterThan(0);
    expect(revealCount(TEXT, MS_PER_CHAR)).toBe(1);
    expect(revealCount(TEXT, MS_PER_CHAR * 5)).toBe(5);
    expect(revealCount(TEXT, MS_PER_CHAR * 5 + MS_PER_CHAR / 2)).toBe(5);
  });

  it('never goes down as time passes and never passes the text length', () => {
    let prev = 0;
    for (let t = 0; t < MS_PER_CHAR * (TEXT.length + 10); t += MS_PER_CHAR / 3) {
      const n = revealCount(TEXT, t);
      expect(n).toBeGreaterThanOrEqual(prev);
      expect(n).toBeLessThanOrEqual(TEXT.length);
      prev = n;
    }
    expect(revealCount(TEXT, MS_PER_CHAR * 1000)).toBe(TEXT.length);
  });

  it('treats negative time as zero', () => {
    expect(revealCount(TEXT, -500)).toBe(0);
  });
});

describe('typewriter: visibleText and isComplete', () => {
  it('slices the text letter by letter', () => {
    expect(visibleText(TEXT, 0)).toBe('');
    expect(visibleText(TEXT, 5)).toBe('HELLO');
    expect(visibleText(TEXT, TEXT.length)).toBe(TEXT);
  });

  it('clamps out-of-range counts', () => {
    expect(visibleText(TEXT, -3)).toBe('');
    expect(visibleText(TEXT, 999)).toBe(TEXT);
  });

  it('reports completion', () => {
    expect(isComplete(TEXT, 0)).toBe(false);
    expect(isComplete(TEXT, TEXT.length - 1)).toBe(false);
    expect(isComplete(TEXT, TEXT.length)).toBe(true);
  });
});

describe('typewriter: skip', () => {
  it('shows the whole text at once', () => {
    expect(skipCount(TEXT)).toBe(TEXT.length);
    expect(visibleText(TEXT, skipCount(TEXT))).toBe(TEXT);
    expect(isComplete(TEXT, skipCount(TEXT))).toBe(true);
  });
});

describe('typewriter: empty text', () => {
  it('is complete from the start and shows nothing', () => {
    expect(revealCount('', 0)).toBe(0);
    expect(revealCount('', 10_000)).toBe(0);
    expect(skipCount('')).toBe(0);
    expect(visibleText('', 5)).toBe('');
    expect(isComplete('', 0)).toBe(true);
  });
});

describe('typewriter: long text', () => {
  const LONG = 'WORD '.repeat(2000);

  it('still reveals at the same rate and finishes', () => {
    expect(revealCount(LONG, MS_PER_CHAR * 100)).toBe(100);
    expect(revealCount(LONG, MS_PER_CHAR * LONG.length * 2)).toBe(LONG.length);
  });

  it('skip shows all of it', () => {
    expect(skipCount(LONG)).toBe(LONG.length);
    expect(visibleText(LONG, skipCount(LONG))).toBe(LONG);
  });
});

describe('typewriter: reduced motion', () => {
  it('shows the full text immediately at time zero', () => {
    expect(revealCount(TEXT, 0, { reducedMotion: true })).toBe(TEXT.length);
  });

  it('works for long and empty text', () => {
    const long = 'X'.repeat(5000);
    expect(revealCount(long, 0, { reducedMotion: true })).toBe(long.length);
    expect(revealCount('', 0, { reducedMotion: true })).toBe(0);
  });

  it('does not change the normal behaviour when off', () => {
    expect(revealCount(TEXT, 0, { reducedMotion: false })).toBe(0);
  });
});
