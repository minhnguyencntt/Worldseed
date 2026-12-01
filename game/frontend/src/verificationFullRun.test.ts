import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Ticket: full verification run recorded. VERIFICATION.md must hold the real
 * results of `npm run verify` (vitest, tsc, both Playwright runs) with date and
 * commit, and its screenshot review must cover the room, door choice, outside
 * view and garden, never mentioning the removed START JOURNEY button.
 */
const docPath = resolve(__dirname, '..', 'VERIFICATION.md');
const text = existsSync(docPath) ? readFileSync(docPath, 'utf8') : '';

function section(title: RegExp): string {
  const m = text.match(new RegExp(`^(#{2,3})\\s+(?:${title.source}).*$`, 'im'));
  if (!m || m.index === undefined) return '';
  const level = m[1].length;
  const rest = text.slice(m.index + m[0].length);
  const next = rest.match(new RegExp(`^#{1,${level}}\\s+`, 'm'));
  return next && next.index !== undefined ? rest.slice(0, next.index) : rest;
}

describe('VERIFICATION.md records the full verify run', () => {
  it('has a date and a commit hash', () => {
    expect(text).toMatch(/\b20\d{2}-\d{2}-\d{2}\b/);
    expect(text).toMatch(/\b[0-9a-f]{7,40}\b/);
  });

  it('names the verify command', () => {
    expect(text).toMatch(/npm run verify/);
  });

  const runs: [string, RegExp][] = [
    ['vitest', /vitest/i],
    ['tsc', /tsc/i],
    ['first Playwright run', /(full )?e2e run|playwright/i],
    ['repeat Playwright run', /repeat/i],
  ];
  for (const [name, re] of runs) {
    it(`${name} is recorded with a real exit code and counts that agree with it`, () => {
      const sec = section(re);
      expect(sec.length, `section for ${name}`).toBeGreaterThan(0);
      const exit = sec.match(/exit(?: code)?:?\s*`?(\d+)\b/i);
      expect(exit, `exit code for ${name}`).not.toBeNull();
      const failed = sec.match(/\b(\d+)\s+failed\b/i);
      const failures = failed ? Number(failed[1]) : 0;
      expect(sec).toMatch(/\b\d+\s+passed\b/i);
      // A zero exit code must come with no failures, and failures with a non-zero exit code.
      expect(exit![1] === '0', `${name}: exit ${exit![1]} vs ${failures} failed`).toBe(failures === 0);
    });
  }
});

describe('VERIFICATION.md screenshot review covers the new screens', () => {
  const review = section(/Screenshot review/);

  it('has a review body', () => {
    expect(review.trim().length).toBeGreaterThan(200);
  });

  const screens: [string, RegExp][] = [
    ['room', /\broom\b/i],
    ['door choice', /door choice/i],
    ['outside view', /outside view/i],
    ['garden', /\bgarden\b/i],
  ];
  for (const [name, re] of screens) {
    it(`has a finding for the ${name}`, () => {
      const lines = review.split('\n').filter((l) => re.test(l));
      expect(lines.length).toBeGreaterThan(0);
      const joined = lines.join(' ');
      expect(joined).toMatch(/overlap/i);
      expect(joined).toMatch(/clip/i);
      expect(joined).toMatch(/pixel/i);
    });
  }

  it('never mentions START JOURNEY anywhere in the file', () => {
    expect(text).not.toMatch(/start\s+journey/i);
  });
});
