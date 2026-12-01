import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * VERIFICATION.md must hold the real results of `npm run free-port && npm run verify`:
 * no "not run" anywhere, a real exit code and pass count for each of the four
 * commands, and no recorded failures.
 */
const docPath = resolve(__dirname, '..', 'VERIFICATION.md');
const text = existsSync(docPath) ? readFileSync(docPath, 'utf8') : '';
const parts = text.split(/^##\s+/m).slice(1).map((p) => {
  const nl = p.indexOf('\n');
  return { title: p.slice(0, nl).trim(), body: p.slice(nl + 1) };
});

const NAMES: [string, RegExp][] = [
  ['vitest', /vitest/i],
  ['tsc', /tsc|type\s*check/i],
  ['full e2e run', /full.*e2e|e2e.*full/i],
  ['repeat e2e run', /repeat/i],
];

function line(body: string, label: string): string {
  const m = body.match(new RegExp(`^\\s*-\\s*${label}:[ \\t]*(.*)$`, 'mi'));
  return m ? m[1].trim() : '';
}

describe('VERIFICATION.md holds real results', () => {
  it('exists and has no "not run" text', () => {
    expect(existsSync(docPath)).toBe(true);
    expect(text).not.toMatch(/not run/i);
  });

  NAMES.forEach(([name, re]) => {
    describe(name, () => {
      const sec = parts.find((p) => re.test(p.title));

      it('has a section', () => {
        expect(sec, `section ${name} missing`).toBeDefined();
      });

      it('records a real exit code of 0', () => {
        expect(line(sec?.body ?? '', 'Exit code')).toMatch(/^0\b/);
      });

      it('records real pass counts and no failures', () => {
        const v = line(sec?.body ?? '', 'Passed');
        expect(v).toMatch(/\d+\s+passed|\d+\s+pass/i);
        expect(v).not.toMatch(/[1-9]\d*\s+(failed|fail|flaky)/i);
      });

      it('records the console-error result', () => {
        expect(line(sec?.body ?? '', 'Console errors').length).toBeGreaterThan(0);
      });
    });
  });
});
