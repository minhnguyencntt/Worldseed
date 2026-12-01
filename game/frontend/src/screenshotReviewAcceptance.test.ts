import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Acceptance: given the screenshots of the verify run, when each is opened,
 * VERIFICATION.md has exactly one verdict per file and none fail.
 */
const dir = resolve(__dirname, '..', 'e2e', 'screenshots');
const docPath = resolve(__dirname, '..', 'VERIFICATION.md');
const doc = existsSync(docPath) ? readFileSync(docPath, 'utf8') : '';
const files = existsSync(dir) ? readdirSync(dir).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)).sort() : [];

const lines = doc.split('\n');
const verdictLines = (file: string) => lines.filter((l) => l.includes('`' + file + '`'));
const verdictOf = (line: string): string | null => {
  const m = line.match(/`[^`]+\.(?:png|jpe?g|webp)`\s*:\s*\**\s*(PASS|FAIL)\b/i);
  return m ? m[1].toUpperCase() : null;
};

describe('VERIFICATION.md screenshot review acceptance', () => {
  it('has screenshots to review', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it('has exactly one verdict line per screenshot file', () => {
    const verdictFileLines = lines.filter((l) => /^\s*[-*]\s+`[^`]+\.(png|jpe?g|webp)`\s*:/i.test(l));
    expect(verdictFileLines.length).toBe(files.length);
  });

  it('lists no file that is not in the screenshot folder', () => {
    const listed = lines
      .map((l) => l.match(/^\s*[-*]\s+`([^`]+\.(?:png|jpe?g|webp))`\s*:/i)?.[1])
      .filter((f): f is string => !!f);
    expect(listed.filter((f) => !files.includes(f))).toEqual([]);
  });

  it('states the total file count matching the folder', () => {
    expect(doc).toMatch(new RegExp(`all ${files.length} screenshots`, 'i'));
  });

  for (const file of files) {
    it(`${file}: one verdict and it is not a fail`, () => {
      const found = verdictLines(file).filter((l) => verdictOf(l));
      expect(found.length, `${file} must have exactly one verdict line`).toBe(1);
      expect(verdictOf(found[0]), `${file} fails review: ${found[0]}`).toBe('PASS');
    });
  }

  it('reports no failing screenshot in the totals', () => {
    expect(doc).toMatch(/Totals:\s*\d+ pass,\s*0 fail/i);
  });
});
