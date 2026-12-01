// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

type Parsed = {
  passed: number;
  failed: number;
  line: string;
  consoleErrors: number;
  failingSpecs: string[];
};
type Mod = {
  parsePlaywrightOutput: (t: string) => Parsed | null;
  buildSection: (o: {
    title: string;
    command: string;
    kind: 'playwright';
    exitCode?: number | null;
    output?: string;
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
