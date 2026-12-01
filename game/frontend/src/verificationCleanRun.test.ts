import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Guard: VERIFICATION.md must record zero failures for vitest, tsc and both
 * Playwright runs, and have exactly one verdict line per screenshot file.
 */
const docPath = resolve(__dirname, '..', 'VERIFICATION.md');
const shotsDir = resolve(__dirname, '..', 'e2e', 'screenshots');

const COMMANDS = ['Vitest', 'tsc', 'Full e2e run', 'Repeat e2e run'] as const;
const SHOT_EXT = /\.(png|jpe?g|webp)$/i;

function readDoc(): string {
  if (!existsSync(docPath)) throw new Error(`VERIFICATION.md is missing at ${docPath}`);
  return readFileSync(docPath, 'utf8');
}

function listScreenshots(): string[] {
  if (!existsSync(shotsDir)) throw new Error(`e2e/screenshots is missing at ${shotsDir}`);
  return readdirSync(shotsDir).filter((f) => SHOT_EXT.test(f)).sort();
}

/** Problems with the record of one command; empty when it is clean. */
export function commandProblems(doc: string, name: string): string[] {
  const sections = doc.split(/^## /m).slice(1);
  const section = sections.find((s) => s.split('\n')[0].trim().toLowerCase() === name.toLowerCase());
  if (!section) return [`${name}: record is missing`];
  const problems: string[] = [];
  const exit = section.match(/Exit code:\s*(\d+)/);
  if (!exit) problems.push(`${name}: no exit code recorded`);
  else if (Number(exit[1]) !== 0) problems.push(`${name}: exit code ${exit[1]}`);
  if (!/(\d+)\s+passed/.test(section)) problems.push(`${name}: no pass count recorded`);
  for (const m of section.matchAll(/(\d+)\s+failed/g)) {
    if (Number(m[1]) > 0) problems.push(`${name}: ${m[1]} failed`);
  }
  return problems;
}

/** Verdict lines per file name: lines like "- `file.png`: PASS — ...". */
export function verdictCounts(doc: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const m of doc.matchAll(/^\s*[-*]\s+`([^`]+)`\s*:\s*(?:PASS|FAIL)\b/gim)) {
    counts.set(m[1], (counts.get(m[1]) ?? 0) + 1);
  }
  return counts;
}

export function verdictProblems(doc: string, files: string[]): string[] {
  const counts = verdictCounts(doc);
  const problems: string[] = [];
  for (const f of files) {
    const n = counts.get(f) ?? 0;
    if (n === 0) problems.push(`${f}: no verdict line`);
    else if (n > 1) problems.push(`${f}: ${n} verdict lines`);
  }
  for (const name of counts.keys()) {
    if (!files.includes(name)) problems.push(`${name}: verdict line names a file that does not exist`);
  }
  return problems;
}

describe('VERIFICATION.md clean run (real record)', () => {
  for (const name of COMMANDS) {
    it(`${name} records zero failures`, () => {
      expect(commandProblems(readDoc(), name)).toEqual([]);
    });
  }

  it('has exactly one verdict line per screenshot file and none for missing files', () => {
    const files = listScreenshots();
    expect(files.length, 'e2e/screenshots has no screenshot files').toBeGreaterThan(0);
    expect(verdictProblems(readDoc(), files)).toEqual([]);
  });
});

describe('guard fails on broken copies of the input', () => {
  const clean = [
    '## Vitest', '- Exit code: 0', '- Passed: 5 passed',
    '## tsc', '- Exit code: 0', '- Passed: 1 passed',
    '## Full e2e run', '- Exit code: 0', '- Passed: 9 passed, 0 failed',
    '## Repeat e2e run', '- Exit code: 0', '- Passed: 18 passed',
    '### Screenshot verdicts',
    '- `a.png`: PASS — ok',
    '- `b.png`: PASS — ok',
  ].join('\n');
  const files = ['a.png', 'b.png'];

  it('accepts a clean copy', () => {
    for (const c of COMMANDS) expect(commandProblems(clean, c)).toEqual([]);
    expect(verdictProblems(clean, files)).toEqual([]);
  });

  it('flags a failure count above zero and names the command', () => {
    const bad = clean.replace('5 passed', '5 passed, 2 failed');
    expect(commandProblems(bad, 'Vitest')[0]).toMatch(/^Vitest: 2 failed/);
  });

  it('flags a nonzero exit code', () => {
    const bad = clean.replace('## tsc\n- Exit code: 0', '## tsc\n- Exit code: 1');
    expect(commandProblems(bad, 'tsc')[0]).toMatch(/^tsc: exit code 1/);
  });

  it('flags a missing command record', () => {
    const bad = clean.replace('## Repeat e2e run', '## Other');
    expect(commandProblems(bad, 'Repeat e2e run')).toEqual(['Repeat e2e run: record is missing']);
  });

  it('flags a missing verdict and names the file', () => {
    const bad = clean.replace('- `b.png`: PASS — ok', '');
    expect(verdictProblems(bad, files)).toEqual(['b.png: no verdict line']);
  });

  it('flags a duplicated verdict and names the file', () => {
    const bad = clean + '\n- `a.png`: FAIL — again';
    expect(verdictProblems(bad, files)).toEqual(['a.png: 2 verdict lines']);
  });

  it('flags a verdict for a file that does not exist', () => {
    const bad = clean + '\n- `ghost.png`: PASS — none';
    expect(verdictProblems(bad, files)[0]).toMatch(/^ghost\.png: .*does not exist/);
  });
});
