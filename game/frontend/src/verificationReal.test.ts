import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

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

const BAD_INTRO: [string, RegExp][] = [
  ['a missing shell', /\bno\s+shell\b|\bshell\b[^.\n]*\b(missing|unavailable|absent)\b|\b(without|lacked|lacking)\b[^.\n]*\bshell\b/i],
  ['results that were not run', /not\s+(been\s+)?run\b|never\s+run\b|wasn'?t\s+run|were\s+not\s+run/i],
  ['earlier sessions', /earlier\s+(sessions?|tickets?)/i],
  ['no real results', /no\s+real\b|nothing\s+here\s+is\s+invented/i],
];

function introOf(doc: string): string {
  const at = doc.search(/^## /m);
  return at >= 0 ? doc.slice(0, at) : doc;
}

describe('VERIFICATION.md intro describes the real scripted run', () => {
  const real = introOf(text);

  BAD_INTRO.forEach(([name, re]) => {
    it(`the file intro has no statement about ${name}`, () => {
      expect(real).not.toMatch(re);
    });
  });

  it('the file intro names the script and the checks it runs', () => {
    expect(real).toMatch(/verify/i);
    expect(real).toMatch(/vitest/i);
    expect(real).toMatch(/tsc/i);
    expect(real).toMatch(/e2e|playwright/i);
    expect(real).toMatch(/screenshot/i);
  });

  describe('builder default intro', () => {
    let built = '';
    it('is built by buildDocument without an existing file', async () => {
      const mod = await import(/* @vite-ignore */ pathToFileURL(resolve(__dirname, '../scripts/verify.mjs')).href);
      built = introOf(mod.buildDocument(['## Vitest\n\n- Exit code: 0\n'], ''));
      expect(built.length).toBeGreaterThan(0);
    });

    BAD_INTRO.forEach(([name, re]) => {
      it(`has no statement about ${name}`, async () => {
        const mod = await import(/* @vite-ignore */ pathToFileURL(resolve(__dirname, '../scripts/verify.mjs')).href);
        const intro = introOf(mod.buildDocument(['## Vitest\n\n- Exit code: 0\n'], ''));
        expect(intro).not.toMatch(re);
      });
    });

    it('names the checks, the screenshots and where results go', async () => {
      const mod = await import(/* @vite-ignore */ pathToFileURL(resolve(__dirname, '../scripts/verify.mjs')).href);
      const intro = introOf(mod.buildDocument(['## Vitest\n\n- Exit code: 0\n'], ''));
      expect(intro).toMatch(/vitest/i);
      expect(intro).toMatch(/tsc/i);
      expect(intro).toMatch(/e2e|playwright/i);
      expect(intro).toMatch(/screenshots?/i);
      expect(intro).toMatch(/VERIFICATION\.md/);
    });
  });
});
