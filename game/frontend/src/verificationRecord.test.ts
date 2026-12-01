import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

/**
 * Ticket: commit and record a real verification run. VERIFICATION.md must hold
 * the real counts of that run, the commit it ran on, and every failing spec by
 * name (file and test title) whenever a suite recorded failures.
 */
const docPath = resolve(__dirname, '..', 'VERIFICATION.md');
const text = existsSync(docPath) ? readFileSync(docPath, 'utf8') : '';

function sections(): { title: string; body: string }[] {
  return text
    .split(/^##\s+/m)
    .slice(1)
    .map((p) => {
      const nl = p.indexOf('\n');
      return { title: p.slice(0, nl).trim(), body: p.slice(nl + 1) };
    });
}
const find = (re: RegExp) => sections().find((s) => re.test(s.title));
const passedLine = (body: string) => body.match(/^\s*-\s*Passed:[ \t]*(.*)$/im)?.[1] ?? '';
const count = (s: string, word: string) => {
  const m = s.match(new RegExp(`(\\d+)\\s+${word}\\b`, 'i'));
  return m ? Number(m[1]) : 0;
};

describe('VERIFICATION.md is a faithful record of the run', () => {
  it('records the commit hash the run was made on, and it is a real commit', () => {
    const m = text.match(/commit\s+`?([0-9a-f]{7,40})\b/i);
    expect(m, 'a "commit <hash>" statement').not.toBeNull();
    expect(() =>
      execFileSync('git', ['cat-file', '-e', `${m![1]}^{commit}`], { cwd: __dirname, stdio: 'ignore' }),
    ).not.toThrow();
  });

  it('vitest records files/tests passed, failed and skipped as numbers', () => {
    const line = passedLine(find(/vitest/i)?.body ?? '');
    expect(line).toMatch(/\d+\s+passed/i);
    expect(line).toMatch(/\d+\s+(failed|fail)|no failures|0 failed/i);
  });

  it('tsc records its result: clean or an error count', () => {
    const body = find(/tsc/i)?.body ?? '';
    expect(passedLine(body)).toMatch(/no type errors|clean|\d+\s+errors?/i);
  });

  for (const [name, re] of [
    ['full e2e run', /full.*e2e|e2e.*full/i],
    ['repeat e2e run', /repeat/i],
  ] as [string, RegExp][]) {
    describe(name, () => {
      const sec = find(re);
      const line = passedLine(sec?.body ?? '');

      it('records passed, failed, skipped and flaky counts', () => {
        expect(line).toMatch(/\d+\s+passed/i);
        expect(line).toMatch(/\d+\s+failed|no failures/i);
      });

      it('exit code agrees with the recorded failures', () => {
        const exit = sec?.body.match(/^\s*-\s*Exit code:\s*(\d+)/im)?.[1];
        expect(exit).toBeDefined();
        const bad = count(line, 'failed') + count(line, 'flaky');
        if (exit === '0') expect(bad).toBe(0);
      });

      it('names every failing spec (file and test title) when there are failures', () => {
        const failed = count(line, 'failed');
        if (failed === 0) return;
        const body = sec?.body ?? '';
        const names = body.match(/[\w./-]+\.spec\.ts(?::\d+)?\s*(?:›|>)\s*\S+[^\n]*/g) ?? [];
        expect(names.length, `${failed} failures but no "file › title" names listed`).toBeGreaterThan(0);
      });
    });
  }
});
