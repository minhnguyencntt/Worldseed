import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Acceptance: a clean committed tree, `npm run verify` run, and VERIFICATION.md
 * records the command, date, commit hash and real passing results of vitest,
 * tsc and both Playwright runs. Per-screenshot verdicts are checked in
 * screenshotReviewAcceptance.test.ts and screenshotVerdicts.test.ts.
 */
const docPath = resolve(__dirname, '..', 'VERIFICATION.md');
const doc = existsSync(docPath) ? readFileSync(docPath, 'utf8') : '';
const head = doc.split(/^##\s/m)[0];
const section = (title: string) =>
  doc.split(/^##\s+/m).find((s) => s.toLowerCase().startsWith(title.toLowerCase())) ?? '';

describe('VERIFICATION.md clean verify run', () => {
  it('records the command, date and commit hash', () => {
    expect(head).toMatch(/npm run verify/);
    expect(head).toMatch(/\b\d{4}-\d{2}-\d{2}\b/);
    expect(head).toMatch(/commit\s+[0-9a-f]{7,40}\b/);
  });

  for (const name of ['Vitest', 'tsc', 'Full e2e run', 'Repeat e2e run']) {
    it(`${name} section records a real passing result`, () => {
      const s = section(name);
      expect(s, `${name} section missing`).not.toBe('');
      expect(s).toMatch(/Command:\s*`[^`]+`/);
      expect(s).toMatch(/Exit code:\s*0\b/);
      expect(s).toMatch(/(\d+)\s+passed/);
      expect(s).not.toMatch(/\b[1-9]\d*\s+failed/);
    });
  }

  it('records skipped counts for both Playwright runs', () => {
    for (const name of ['Full e2e run', 'Repeat e2e run']) {
      expect(section(name), name).toMatch(/skipped/i);
    }
  });
});
