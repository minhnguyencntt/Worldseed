import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * VERIFICATION.md format: one `## ` section per command, in this order:
 * vitest, tsc, full e2e run, repeat e2e run. Each section has bullet lines
 *   - Command: `...`
 *   - Exit code: <number> | not run
 *   - Passed: <line from the real output> | not run
 *   - Console errors: <result> | not run
 * A command that was not really run says "not run" and carries no numbers.
 */
const docPath = resolve(__dirname, '..', 'VERIFICATION.md');

const SECTIONS: { name: string; heading: RegExp; command: RegExp }[] = [
  { name: 'vitest', heading: /vitest/i, command: /vitest/i },
  { name: 'tsc', heading: /tsc|type\s*check/i, command: /tsc/i },
  { name: 'full e2e run', heading: /full.*e2e|e2e.*full/i, command: /playwright|test:e2e/i },
  { name: 'repeat e2e run', heading: /repeat/i, command: /playwright|test:e2e/i },
];

function sections(text: string): { title: string; body: string }[] {
  const parts = text.split(/^##\s+/m).slice(1);
  return parts.map((p) => {
    const nl = p.indexOf('\n');
    return nl === -1
      ? { title: p.trim(), body: '' }
      : { title: p.slice(0, nl).trim(), body: p.slice(nl + 1) };
  });
}

function line(body: string, label: string): string | undefined {
  const m = body.match(new RegExp(`^\\s*-\\s*${label}:[ \\t]*(.*)$`, 'mi'));
  return m ? m[1].trim() : undefined;
}

describe('VERIFICATION.md', () => {
  it('exists in game/frontend', () => {
    expect(existsSync(docPath), `${docPath} is missing`).toBe(true);
  });

  const text = existsSync(docPath) ? readFileSync(docPath, 'utf8') : '';
  const found = sections(text);

  it('has exactly one section per command', () => {
    expect(found.length).toBe(SECTIONS.length);
    for (const s of SECTIONS) {
      const matches = found.filter((f) => s.heading.test(f.title));
      expect(matches.length, `sections matching ${s.name}`).toBe(1);
    }
    for (const f of found) {
      const matching = SECTIONS.filter((s) => s.heading.test(f.title));
      expect(matching.length, `patterns matching heading "${f.title}"`).toBe(1);
    }
  });

  SECTIONS.forEach((s, i) => {
    describe(`section ${i + 1}: ${s.name}`, () => {
      const sec = found[i];

      it('has a matching heading', () => {
        expect(sec, `section ${i + 1} missing`).toBeDefined();
        expect(sec.title).toMatch(s.heading);
      });

      it('has a Command line naming the command', () => {
        const v = line(sec?.body ?? '', 'Command');
        expect(v, 'missing "- Command:" line').toBeDefined();
        expect(v).toMatch(s.command);
      });

      it('has an Exit code line: a number, or "not run"', () => {
        const v = line(sec?.body ?? '', 'Exit code');
        expect(v, 'missing "- Exit code:" line').toBeDefined();
        expect(v).toMatch(/^(\d+|not run)\b/i);
      });

      it('has a Passed line: real counts, or "not run" with no numbers', () => {
        const v = line(sec?.body ?? '', 'Passed');
        expect(v, 'missing "- Passed:" line').toBeDefined();
        expect(v!.length).toBeGreaterThan(0);
        if (/not run/i.test(v!)) {
          expect(v).not.toMatch(/\d/);
        } else {
          expect(v).toMatch(/\d/);
        }
      });

      it('has a Console errors line', () => {
        const v = line(sec?.body ?? '', 'Console errors');
        expect(v, 'missing "- Console errors:" line').toBeDefined();
        expect(v!.length).toBeGreaterThan(0);
      });

      it('is consistent: exit code, Passed and Console errors are all "not run" together', () => {
        const body = sec?.body ?? '';
        const exit = line(body, 'Exit code') ?? '';
        const notRun = [exit, line(body, 'Passed') ?? '', line(body, 'Console errors') ?? ''].map(
          (v) => /^not run\b/i.test(v),
        );
        expect(new Set(notRun).size, 'mixed "not run" and real values').toBe(1);
        if (notRun[0]) {
          expect(exit).not.toMatch(/\d/);
        }
      });

      it('every Passed line is real counts or "not run"', () => {
        const all = [...(sec?.body ?? '').matchAll(/^\s*-\s*Passed:[ \t]*(.*)$/gim)].map((m) => m[1]);
        expect(all.length).toBeGreaterThanOrEqual(1);
        for (const v of all) {
          expect(v).toMatch(/\d.*(passed|pass)|^not run$/i);
        }
      });
    });
  });
});
