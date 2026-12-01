// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest';
import { resolve, join } from 'node:path';
import { mkdtempSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

type Parsed = {
  passed: number;
  failed: number;
  line: string;
  consoleErrors: number;
  failingSpecs: string[];
};
type Mod = {
  clearScreenshots: (dir: string) => void;
  checkTree: (status: string) => { clean: boolean; files: string[] };
  findUnreviewed: (files: string[], doc: string) => string[];
  parsePlaywrightOutput: (t: string) => Parsed | null;
  buildSection: (o: {
    title: string;
    command: string;
    kind: 'playwright';
    exitCode?: number | null;
    output?: string;
    screenshots?: string[];
    existing?: string;
  }) => string;
};

let mod: Mod;
beforeAll(async () => {
  mod = (await import(pathToFileURL(resolve(__dirname, '..', 'scripts', 'verify.mjs')).href)) as Mod;
});

const FAILING = `
Running 12 tests using 2 workers

  1) [chromium] › e2e/door-garden.spec.ts:79:5 › touch flow ─────────────────

    Error: expect(locator).toBeVisible() failed

  2) [chromium] › e2e/room-loot-all.spec.ts:62:3 › loots everything ──────────

    Error: timeout

  2) [mobile] › e2e/room-loot-all.spec.ts:62:3 › loots everything ────────────

    Error: timeout

  2 failed
    [chromium] › e2e/door-garden.spec.ts:79:5 › touch flow
    [chromium] › e2e/room-loot-all.spec.ts:62:3 › loots everything
  10 passed (30s)
`;

const PASSING = `
Running 12 tests using 2 workers

  12 passed (20s)
`;

const run = (output: string) =>
  mod.buildSection({
    title: 'Full Playwright run',
    command: 'npx playwright test',
    kind: 'playwright',
    exitCode: 1,
    output,
  });

describe('failing Playwright specs by name', () => {
  it('lists both failing specs as file:line, deduplicated, in order, and keeps totals', () => {
    const r = mod.parsePlaywrightOutput(FAILING)!;
    expect(r.passed).toBe(10);
    expect(r.failed).toBe(2);
    expect(r.failingSpecs).toEqual([
      'e2e/door-garden.spec.ts:79',
      'e2e/room-loot-all.spec.ts:62',
    ]);
  });

  it('prints each failing spec in the section text under the totals', () => {
    const s = run(FAILING);
    expect(s).toContain('10 passed, 2 failed');
    expect(s).toContain('e2e/door-garden.spec.ts:79');
    expect(s).toContain('e2e/room-loot-all.spec.ts:62');
    expect(s.indexOf('e2e/door-garden.spec.ts:79')).toBeLessThan(
      s.indexOf('e2e/room-loot-all.spec.ts:62'),
    );
    expect(s.split('e2e/room-loot-all.spec.ts:62').length - 1).toBe(1);
    expect(s.indexOf('10 passed, 2 failed')).toBeLessThan(s.indexOf('e2e/door-garden.spec.ts:79'));
  });

  it('has no failing list when everything passes', () => {
    const r = mod.parsePlaywrightOutput(PASSING)!;
    expect(r.passed).toBe(12);
    expect(r.failed).toBe(0);
    expect(r.failingSpecs).toEqual([]);
    const s = mod.buildSection({
      title: 'Full Playwright run',
      command: 'npx playwright test',
      kind: 'playwright',
      exitCode: 0,
      output: PASSING,
    });
    expect(s).toContain('12 passed');
    expect(s).not.toMatch(/\.spec\.ts:\d+/);
  });
});

const V = (f: string, v = 'PASS') => `- \`${f}\`: ${v} — 390x844. No clipping.`;
const DOC = (...files: string[]) =>
  ['# Verification', '', '### Screenshot verdicts', ...files.map((f) => V(f))].join('\n') + '\n';

describe('findUnreviewed', () => {
  const files = ['a.png', 'b.png', 'c.png'];

  it('is empty when every file has a verdict', () => {
    expect(mod.findUnreviewed(files, DOC('a.png', 'b.png', 'c.png'))).toEqual([]);
  });

  it('lists only the files without a verdict, in folder order', () => {
    expect(mod.findUnreviewed(files, DOC('a.png', 'c.png'))).toEqual(['b.png']);
    expect(mod.findUnreviewed(files, DOC('b.png'))).toEqual(['a.png', 'c.png']);
  });

  it('lists every file when none has a verdict', () => {
    expect(mod.findUnreviewed(files, DOC())).toEqual(files);
    expect(mod.findUnreviewed(files, '')).toEqual(files);
  });

  it('is empty for an empty screenshots folder', () => {
    expect(mod.findUnreviewed([], DOC('a.png'))).toEqual([]);
    expect(mod.findUnreviewed([], '')).toEqual([]);
  });

  it('counts a FAIL verdict as reviewed and ignores a name that only appears in prose', () => {
    const doc = DOC() + V('a.png', 'FAIL') + '\nSee b.png for details, and `c.png` is mentioned here.\n';
    expect(mod.findUnreviewed(files, doc)).toEqual(['b.png', 'c.png']);
  });

  it('does not change or rewrite the existing verdict lines', () => {
    const doc = DOC('a.png', 'c.png');
    const before = doc;
    mod.findUnreviewed(files, doc);
    expect(doc).toBe(before);
    const section = mod.buildSection({
      title: 'Full Playwright run',
      command: 'npx playwright test',
      kind: 'playwright',
      exitCode: 0,
      output: PASSING,
      screenshots: files,
      existing: doc,
    });
    for (const f of ['a.png', 'c.png']) expect(section).not.toContain(V(f));
  });
});

describe('buildSection Unreviewed screenshots', () => {
  const build = (screenshots: string[], existing: string) =>
    mod.buildSection({
      title: 'Full Playwright run',
      command: 'npx playwright test',
      kind: 'playwright',
      exitCode: 0,
      output: PASSING,
      screenshots,
      existing,
    });

  it('lists the files without a verdict under an Unreviewed screenshots heading', () => {
    const s = build(['a.png', 'b.png', 'c.png'], DOC('a.png'));
    expect(s).toMatch(/Unreviewed screenshots/);
    const tail = s.slice(s.indexOf('Unreviewed screenshots'));
    expect(tail).toContain('b.png');
    expect(tail).toContain('c.png');
    expect(tail).not.toContain('a.png');
  });

  it('has no Unreviewed list when all are reviewed or the folder is empty', () => {
    expect(build(['a.png'], DOC('a.png'))).not.toContain('Unreviewed screenshots');
    expect(build([], DOC())).not.toContain('Unreviewed screenshots');
  });

  it('adds no command section: the heading is not a level-two heading', () => {
    const s = build(['a.png'], DOC());
    expect(s.match(/^## /gm)?.length).toBe(1);
  });
});

describe('checkTree (git status --porcelain)', () => {
  it('reports clean for empty or whitespace-only status', () => {
    expect(mod.checkTree('')).toEqual({ clean: true, files: [] });
    expect(mod.checkTree('  \n\n')).toEqual({ clean: true, files: [] });
  });

  it('reports modified files by name', () => {
    const r = mod.checkTree(' M src/a.ts\nM  src/b.ts\nMM src/c.ts\n');
    expect(r.clean).toBe(false);
    expect(r.files).toEqual(['src/a.ts', 'src/b.ts', 'src/c.ts']);
  });

  it('reports untracked files by name', () => {
    const r = mod.checkTree('?? src/new.ts\n?? scripts/tmp.mjs\n');
    expect(r.clean).toBe(false);
    expect(r.files).toEqual(['src/new.ts', 'scripts/tmp.mjs']);
  });

  it('reports a mixed list', () => {
    const r = mod.checkTree(' M src/a.ts\n?? src/new.ts\n D src/gone.ts\n');
    expect(r.clean).toBe(false);
    expect(r.files).toEqual(['src/a.ts', 'src/new.ts', 'src/gone.ts']);
  });

  it('uses the new name of a rename line', () => {
    const r = mod.checkTree('R  src/old.ts -> src/renamed.ts\n');
    expect(r.clean).toBe(false);
    expect(r.files).toEqual(['src/renamed.ts']);
  });

  it('handles paths with spaces, quoted or not', () => {
    const r = mod.checkTree('?? "src/my file.ts"\n M src/other file.ts\n');
    expect(r.files).toEqual(['src/my file.ts', 'src/other file.ts']);
  });

  it('reports clean when every entry is outside game/frontend', () => {
    const r = mod.checkTree(' M ../../playbook.json\n?? ../../scripts/\n');
    expect(r).toEqual({ clean: true, files: [] });
  });

  it('reports a modified file inside game/frontend and lists it', () => {
    const r = mod.checkTree(' M ../../playbook.json\n M src/a.ts\n');
    expect(r.clean).toBe(false);
    expect(r.files).toEqual(['src/a.ts']);
  });

  it('reports an untracked file inside game/frontend and lists it', () => {
    const r = mod.checkTree('?? ../../scripts/\n?? src/new.ts\n');
    expect(r.clean).toBe(false);
    expect(r.files).toEqual(['src/new.ts']);
  });

  it('lists only the frontend files from a mixed set', () => {
    const r = mod.checkTree(
      ' M ../../playbook.json\n M src/a.ts\n?? ../../scripts/\n?? e2e/new.spec.ts\n D ../../README.md\n',
    );
    expect(r.clean).toBe(false);
    expect(r.files).toEqual(['src/a.ts', 'e2e/new.spec.ts']);
  });
});

describe('verifyExitCode (screenshots without a verdict fail verify)', () => {
  type R = { code: number; missing: string[] };
  const exit = (files: string[], doc: string, failures: number) =>
    (mod as unknown as { verifyExitCode: (f: string[], d: string, n: number) => R }).verifyExitCode(
      files,
      doc,
      failures,
    );

  it('is nonzero and names the one file with no verdict', () => {
    const r = exit(['a.png', 'b.png', 'c.png'], DOC('a.png', 'c.png'), 0);
    expect(r.code).not.toBe(0);
    expect(r.missing).toEqual(['b.png']);
  });

  it('is zero when every file has a verdict and there are no failures', () => {
    const r = exit(['a.png', 'b.png'], DOC('a.png', 'b.png'), 0);
    expect(r.code).toBe(0);
    expect(r.missing).toEqual([]);
  });

  it('does not count a verdict for a longer name as a verdict for its substring', () => {
    const r = exit(['room.png', 'room-door.png'], DOC('room-door.png'), 0);
    expect(r.code).not.toBe(0);
    expect(r.missing).toEqual(['room.png']);
  });

  it('is zero for an empty screenshot list with no failures', () => {
    const r = exit([], DOC(), 0);
    expect(r.code).toBe(0);
    expect(r.missing).toEqual([]);
  });

  it('is nonzero when failures exist even with every verdict present', () => {
    const r = exit(['a.png'], DOC('a.png'), 3);
    expect(r.code).not.toBe(0);
    expect(r.missing).toEqual([]);
  });
});

describe('clearScreenshots', () => {
  it('deletes only .png files directly in the folder', () => {
    const dir = mkdtempSync(join(tmpdir(), 'shots-'));
    try {
      writeFileSync(join(dir, 'a.png'), 'x');
      writeFileSync(join(dir, 'b.png'), 'x');
      writeFileSync(join(dir, 'notes.txt'), 'x');
      mkdirSync(join(dir, 'sub'));
      writeFileSync(join(dir, 'sub', 'c.png'), 'x');
      mod.clearScreenshots(dir);
      expect(existsSync(join(dir, 'a.png'))).toBe(false);
      expect(existsSync(join(dir, 'b.png'))).toBe(false);
      expect(existsSync(join(dir, 'notes.txt'))).toBe(true);
      expect(existsSync(join(dir, 'sub', 'c.png'))).toBe(true);
      expect(existsSync(dir)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('does not throw for a missing folder', () => {
    const dir = join(tmpdir(), 'shots-missing-' + Date.now());
    expect(() => mod.clearScreenshots(dir)).not.toThrow();
  });
});

type Detailed = Parsed & { failingDetails: { spec: string; message: string }[] };

const ESC = String.fromCharCode(27);
const WITH_ERRORS = `
Running 12 tests using 2 workers

  1) [chromium] › e2e/door-garden.spec.ts:79:5 › touch flow ─────────────────

    ${ESC}[31mError: ${ESC}[39mexpect(locator).toBeVisible() failed

    Locator: .door-choice

  2) [chromium] › e2e/room-loot-all.spec.ts:62:3 › loots everything ──────────

    Error: Test timeout of 30000ms exceeded.

  2) [mobile] › e2e/room-loot-all.spec.ts:62:3 › loots everything ────────────

    Error: Test timeout of 30000ms exceeded.

  2 failed
  10 passed (30s)
`;

describe('first error line of each failing spec', () => {
  it('keeps file:line in failingSpecs and records each first error line once', () => {
    const r = mod.parsePlaywrightOutput(WITH_ERRORS) as Detailed;
    expect(r.failingSpecs).toEqual(['e2e/door-garden.spec.ts:79', 'e2e/room-loot-all.spec.ts:62']);
    expect(r.failingDetails).toEqual([
      { spec: 'e2e/door-garden.spec.ts:79', message: 'Error: expect(locator).toBeVisible() failed' },
      { spec: 'e2e/room-loot-all.spec.ts:62', message: 'Error: Test timeout of 30000ms exceeded.' },
    ]);
  });

  it('prints the message after the file:line, once per spec', () => {
    const s = run(WITH_ERRORS);
    const lines = s.split('\n');
    const a = lines.filter((l) => l.includes('e2e/door-garden.spec.ts:79'));
    const b = lines.filter((l) => l.includes('e2e/room-loot-all.spec.ts:62'));
    expect(a).toHaveLength(1);
    expect(b).toHaveLength(1);
    expect(a[0].indexOf('e2e/door-garden.spec.ts:79')).toBeLessThan(
      a[0].indexOf('Error: expect(locator).toBeVisible() failed'),
    );
    expect(b[0].indexOf('e2e/room-loot-all.spec.ts:62')).toBeLessThan(
      b[0].indexOf('Error: Test timeout of 30000ms exceeded.'),
    );
    expect(s).not.toContain(ESC);
  });

  it('keeps the file:line entry with no message when a failing test shows no error line', () => {
    const out = `
  1) [chromium] › e2e/a.spec.ts:5:1 › no error shown ─────────

  1 failed
  3 passed (5s)
`;
    const r = mod.parsePlaywrightOutput(out) as Detailed;
    expect(r.failingSpecs).toEqual(['e2e/a.spec.ts:5']);
    expect(r.failingDetails).toEqual([{ spec: 'e2e/a.spec.ts:5', message: '' }]);
    expect(run(out)).toContain('e2e/a.spec.ts:5');
  });

  it('prints no failing list for an all-passing output', () => {
    const r = mod.parsePlaywrightOutput(PASSING) as Detailed;
    expect(r.failingDetails).toEqual([]);
    const s = mod.buildSection({
      title: 'Full Playwright run',
      command: 'npx playwright test',
      kind: 'playwright',
      exitCode: 0,
      output: PASSING,
    });
    expect(s).not.toMatch(/failing/i);
    expect(s).not.toMatch(/\.spec\.ts:\d+/);
  });
});
