// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * scripts/verify.mjs must export these pure functions (importing it must NOT
 * run any command; main only runs when the file is executed directly):
 *
 *   parseVitestOutput(text)     -> { passed: number, failed: number, line: string } | null
 *   parsePlaywrightOutput(text) -> { passed: number, failed: number, line: string, consoleErrors: number } | null
 *   buildSection({ title, command, kind, exitCode, output })
 *        kind: 'vitest' | 'tsc' | 'playwright'
 *        exitCode null/undefined => the command was not run
 *        returns "## <title>\n\n- Command: `...`\n- Exit code: ...\n- Passed: ...\n- Console errors: ...\n"
 *   buildDocument(sections: string[]) -> full VERIFICATION.md text
 */
type Mod = {
  parseVitestOutput: (t: string) => { passed: number; failed: number; line: string } | null;
  parsePlaywrightOutput: (
    t: string,
  ) => { passed: number; failed: number; line: string; consoleErrors: number } | null;
  buildSection: (o: {
    title: string;
    command: string;
    kind: 'vitest' | 'tsc' | 'playwright';
    exitCode?: number | null;
    output?: string;
  }) => string;
  buildDocument: (sections: string[]) => string;
};

let m: Mod;
beforeAll(async () => {
  const file = resolve(__dirname, '..', 'scripts', 'verify.mjs');
  m = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Mod;
});

const VITEST_OK = `
 RUN  v3.0.0 /repo/game/frontend

 ✓ src/a.test.ts (3 tests) 5ms
 ✓ src/b.test.ts (4 tests) 7ms

 Test Files  2 passed (2)
      Tests  284 passed (284)
   Start at  10:00:00
   Duration  4.21s
`;

const VITEST_FAIL = `
 Test Files  1 failed | 1 passed (2)
      Tests  2 failed | 282 passed (284)
`;

const PW_OK = `
Running 441 tests using 4 workers
  441 passed (3.2m)
`;

const PW_FAIL = `
Running 10 tests using 2 workers
  [chromium] › a.spec.ts:3:1 › x
    Error: expect(received).toEqual(expected)
  1 failed
    a.spec.ts:3:1 › x
  9 passed (20.0s)
`;

const CMD = {
  vitest: 'npx vitest run',
  tsc: 'npx tsc --noEmit',
  e2e: 'npm run test:e2e',
  repeat: 'npx playwright test --repeat-each=2',
};

function line(body: string, label: string): string | undefined {
  const r = body.match(new RegExp(`^\\s*-\\s*${label}:[ \\t]*(.*)$`, 'mi'));
  return r ? r[1].trim() : undefined;
}

function body(section: string): string {
  return section.replace(/^##[^\n]*\n/, '');
}

describe('parsers', () => {
  it('parses a passing vitest run', () => {
    const r = m.parseVitestOutput(VITEST_OK)!;
    expect(r.passed).toBe(284);
    expect(r.failed).toBe(0);
    expect(r.line).toMatch(/284 passed/);
  });

  it('parses a failing vitest run', () => {
    const r = m.parseVitestOutput(VITEST_FAIL)!;
    expect(r.passed).toBe(282);
    expect(r.failed).toBe(2);
  });

  it('returns null when vitest output has no summary', () => {
    expect(m.parseVitestOutput('boom')).toBeNull();
  });

  it('parses a passing Playwright run', () => {
    const r = m.parsePlaywrightOutput(PW_OK)!;
    expect(r.passed).toBe(441);
    expect(r.failed).toBe(0);
    expect(r.consoleErrors).toBe(0);
    expect(r.line).toMatch(/441 passed/);
  });

  it('parses a failing Playwright run', () => {
    const r = m.parsePlaywrightOutput(PW_FAIL)!;
    expect(r.passed).toBe(9);
    expect(r.failed).toBe(1);
  });

  it('counts console errors reported in Playwright output', () => {
    const out = `${PW_OK}\nconsole error: Failed to load resource\nconsole error: boom\n`;
    expect(m.parsePlaywrightOutput(out)!.consoleErrors).toBe(2);
  });

  it('returns null when Playwright output has no summary', () => {
    expect(m.parsePlaywrightOutput('')).toBeNull();
  });
});

describe('buildSection', () => {
  it('vitest: Command, Exit code, Passed from the real output', () => {
    const s = m.buildSection({
      title: 'Vitest',
      command: CMD.vitest,
      kind: 'vitest',
      exitCode: 0,
      output: VITEST_OK,
    });
    expect(s).toMatch(/^## Vitest\n/);
    const b = body(s);
    expect(line(b, 'Command')).toContain('npx vitest run');
    expect(line(b, 'Exit code')).toBe('0');
    expect(line(b, 'Passed')).toMatch(/284 passed/);
    expect(line(b, 'Console errors')).toBeTruthy();
  });

  it('tsc: exit 0 gives a Passed line with a digit and "passed"', () => {
    const s = m.buildSection({
      title: 'tsc',
      command: CMD.tsc,
      kind: 'tsc',
      exitCode: 0,
      output: '',
    });
    const b = body(s);
    expect(line(b, 'Command')).toContain('tsc');
    expect(line(b, 'Exit code')).toBe('0');
    expect(line(b, 'Passed')).toMatch(/\d.*passed/i);
    expect(line(b, 'Console errors')).toBeTruthy();
  });

  it('playwright: records the real non-zero exit code and counts', () => {
    const s = m.buildSection({
      title: 'Full e2e run',
      command: CMD.e2e,
      kind: 'playwright',
      exitCode: 1,
      output: PW_FAIL,
    });
    const b = body(s);
    expect(line(b, 'Exit code')).toBe('1');
    expect(line(b, 'Passed')).toMatch(/9 passed/);
  });

  it('playwright: reports console errors found in the output', () => {
    const s = m.buildSection({
      title: 'Full e2e run',
      command: CMD.e2e,
      kind: 'playwright',
      exitCode: 0,
      output: `${PW_OK}\nconsole error: boom\n`,
    });
    expect(line(body(s), 'Console errors')).toMatch(/1/);
  });

  it('playwright: a clean run says no console errors', () => {
    const s = m.buildSection({
      title: 'Full e2e run',
      command: CMD.e2e,
      kind: 'playwright',
      exitCode: 0,
      output: PW_OK,
    });
    expect(line(body(s), 'Console errors')).toMatch(/none|no |0/i);
  });

  it.each(['vitest', 'tsc', 'playwright'] as const)(
    '%s: an unrun command is "not run" everywhere with no numbers',
    (kind) => {
      const s = m.buildSection({ title: 'Repeat e2e run', command: CMD.repeat, kind, exitCode: null });
      const b = body(s);
      expect(line(b, 'Command')).toBeTruthy();
      expect(line(b, 'Exit code')).toBe('not run');
      expect(line(b, 'Passed')).toBe('not run');
      expect(line(b, 'Console errors')).toMatch(/^not run$/i);
    },
  );
});

describe('buildDocument passes the verificationDoc format checks', () => {
  const SECTIONS = [
    { name: 'vitest', heading: /vitest/i, command: /vitest/i },
    { name: 'tsc', heading: /tsc|type\s*check/i, command: /tsc/i },
    { name: 'full e2e run', heading: /full.*e2e|e2e.*full/i, command: /playwright|test:e2e/i },
    { name: 'repeat e2e run', heading: /repeat/i, command: /playwright|test:e2e/i },
  ];

  function build(repeatRun: boolean): string {
    return m.buildDocument([
      m.buildSection({ title: 'Vitest', command: CMD.vitest, kind: 'vitest', exitCode: 0, output: VITEST_OK }),
      m.buildSection({ title: 'tsc', command: CMD.tsc, kind: 'tsc', exitCode: 0, output: '' }),
      m.buildSection({ title: 'Full e2e run', command: CMD.e2e, kind: 'playwright', exitCode: 0, output: PW_OK }),
      m.buildSection({
        title: 'Repeat e2e run',
        command: CMD.repeat,
        kind: 'playwright',
        exitCode: repeatRun ? 0 : null,
        output: repeatRun ? PW_OK : undefined,
      }),
    ]);
  }

  function split(text: string): { title: string; body: string }[] {
    return text
      .split(/^##\s+/m)
      .slice(1)
      .map((p) => {
        const nl = p.indexOf('\n');
        return nl === -1
          ? { title: p.trim(), body: '' }
          : { title: p.slice(0, nl).trim(), body: p.slice(nl + 1) };
      });
  }

  it.each([true, false])('document (repeat run executed: %s) follows the format', (repeatRun) => {
    const found = split(build(repeatRun));
    expect(found.length).toBe(4);
    SECTIONS.forEach((s, i) => {
      const sec = found[i];
      expect(sec.title).toMatch(s.heading);
      expect(SECTIONS.filter((x) => x.heading.test(sec.title)).length).toBe(1);
      expect(line(sec.body, 'Command')).toMatch(s.command);
      const exit = line(sec.body, 'Exit code')!;
      expect(exit).toMatch(/^(\d+|not run)\b/i);
      const passed = line(sec.body, 'Passed')!;
      if (/not run/i.test(passed)) expect(passed).not.toMatch(/\d/);
      else {
        expect(passed).toMatch(/\d/);
        expect(passed).toMatch(/\d.*(passed|pass)/i);
      }
      const cons = line(sec.body, 'Console errors')!;
      expect(cons.length).toBeGreaterThan(0);
      const flags = [exit, passed, cons].map((v) => /^not run\b/i.test(v));
      expect(new Set(flags).size).toBe(1);
      if (flags[0]) expect(exit).not.toMatch(/\d/);
    });
  });

  it('marks only the repeat section as not run when it was skipped', () => {
    const found = split(build(false));
    expect(line(found[3].body, 'Exit code')).toBe('not run');
    expect(line(found[0].body, 'Exit code')).toBe('0');
  });
});

/**
 * buildDocument(sections, existingText) is a pure function of the existing
 * VERIFICATION.md text and the new sections: it rewrites only the four command
 * sections and keeps everything from the Screenshot review heading on, byte for byte.
 */
describe('buildDocument keeps the Screenshot review', () => {
  const STALE = (name: string) =>
    `## ${name}\n\n- Command: \`old\`\n- Exit code: not run\n- Passed: not run\n- Console errors: not run\n`;

  // Odd content: blank lines, trailing spaces, tabs, a table, no final newline.
  const REVIEW =
    '### Screenshot review\n\n' +
    'Opened 3 images.   \n\n\n' +
    '| Viewport | Signboard |\n|---|---|\n| 320x568 | ok \t|\n' +
    '  indented line with trailing spaces   \n' +
    '\n- Defect: last line clipped  \n\nfinal line without newline';

  const INTRO = '# Verification\n\nHand-written intro.  \n\n';

  const sectionsOut = () => [
    m.buildSection({ title: 'vitest', command: CMD.vitest, kind: 'vitest', exitCode: 0, output: VITEST_OK }),
    m.buildSection({ title: 'tsc', command: CMD.tsc, kind: 'tsc', exitCode: 0, output: '' }),
    m.buildSection({ title: 'Full e2e run', command: CMD.e2e, kind: 'playwright', exitCode: 0, output: PW_OK }),
    m.buildSection({ title: 'Repeat e2e run', command: CMD.repeat, kind: 'playwright', exitCode: 1, output: PW_FAIL }),
  ];

  const build = (existing: string) =>
    (m.buildDocument as (s: string[], e?: string) => string)(sectionsOut(), existing);

  function sec(doc: string, heading: RegExp): string {
    const parts = doc.split(/^## /m).slice(1);
    const hit = parts.find((p) => heading.test(p.split('\n')[0]));
    expect(hit).toBeDefined();
    return hit!;
  }

  it('review nested under the last command section is byte-for-byte unchanged', () => {
    const existing =
      INTRO + STALE('vitest') + '\n' + STALE('tsc') + '\n' + STALE('Full e2e run') + '\n' +
      STALE('Repeat e2e run') + '\n' + REVIEW;
    const out = build(existing);

    expect(out.endsWith(REVIEW)).toBe(true);
    expect(out.slice(out.indexOf('### Screenshot review'))).toBe(REVIEW);
    expect(out.startsWith(INTRO)).toBe(true);

    const vit = sec(out, /vitest/i);
    expect(line(vit, 'Command')).toContain('npx vitest run');
    expect(line(vit, 'Exit code')).toBe('0');
    expect(line(vit, 'Passed')).toMatch(/284 passed/);
    expect(line(vit, 'Console errors')).toBeTruthy();

    const tsc = sec(out, /tsc/i);
    expect(line(tsc, 'Command')).toContain('tsc');
    expect(line(tsc, 'Exit code')).toBe('0');
    expect(line(tsc, 'Passed')).toMatch(/passed/i);

    const full = sec(out, /full/i);
    expect(line(full, 'Exit code')).toBe('0');
    expect(line(full, 'Passed')).toMatch(/441 passed/);

    const rep = sec(out, /repeat/i);
    expect(line(rep, 'Command')).toContain('--repeat-each=2');
    expect(line(rep, 'Exit code')).toBe('1');
    expect(line(rep, 'Passed')).toMatch(/9 passed/);
    expect(line(rep, 'Console errors')).toBeTruthy();

    // old stale values are gone from the command sections
    expect(out.slice(0, out.indexOf('### Screenshot review'))).not.toMatch(/Command: `old`/);
  });

  it('review as its own ## section is byte-for-byte unchanged', () => {
    const review = '## Screenshot review\n\nText  \n\n\nlast line no newline';
    const existing =
      INTRO + STALE('vitest') + '\n' + STALE('tsc') + '\n' + STALE('Full e2e run') + '\n' +
      STALE('Repeat e2e run') + '\n' + review;
    const out = build(existing);
    expect(out.endsWith(review)).toBe(true);
    expect(line(sec(out, /vitest/i), 'Passed')).toMatch(/284 passed/);
    expect(line(sec(out, /repeat/i), 'Exit code')).toBe('1');
  });

  it('does not invent a Screenshot review when the file has none', () => {
    const existing =
      INTRO + STALE('vitest') + '\n' + STALE('tsc') + '\n' + STALE('Full e2e run') + '\n' +
      STALE('Repeat e2e run');
    const out = build(existing);
    expect(out).not.toMatch(/screenshot review/i);
    expect(line(sec(out, /vitest/i), 'Passed')).toMatch(/284 passed/);
    expect(line(sec(out, /repeat/i), 'Exit code')).toBe('1');
  });

  it('is pure: the same input gives the same output', () => {
    const existing = INTRO + STALE('vitest') + '\n' + STALE('tsc') + '\n' + STALE('Full e2e run') + '\n' +
      STALE('Repeat e2e run') + '\n' + REVIEW;
    expect(build(existing)).toBe(build(existing));
  });
});
