// Scenario: the contribution sheet must paint above every other component overlay.
// Given the component sources read as raw text at build time,
// When each file's z-index class tokens are collected,
// Then the sheet's largest z value is greater than the largest z value of every other component file.
import { describe, expect, it } from 'vitest';
import sheetSrc from '../src/components/ContributionSheet.tsx?raw';

// Every component source file, read as raw text at build time (no app or browser is started).
const componentSources = import.meta.glob('../src/components/**/*.tsx', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

// Matches both the arbitrary form z-[NN] and the scale form z-NN, and not tokens such as "fz-1".
const Z_CLASS_PATTERN = /(?<![\w-])z-(?:\[(\d+)\]|(\d+)\b)/g;

// Returns the largest z value declared in one source, or undefined when the file declares no z-index class.
function maxZ(source: string): number | undefined {
  const values = [...source.matchAll(Z_CLASS_PATTERN)].map((match) => Number(match[1] ?? match[2]));
  return values.length === 0 ? undefined : Math.max(...values);
}

// Builds a map from file path to its max z value, for every component file that declares one.
// ContributionSheet.tsx itself is skipped; it is the subject under test.
function maxZByFile(sources: Record<string, string>): Record<string, number> {
  const result: Record<string, number> = {};
  for (const [path, source] of Object.entries(sources)) {
    if (path.endsWith('/ContributionSheet.tsx')) continue;
    const z = maxZ(source);
    if (z !== undefined) result[path] = z;
  }
  return result;
}

describe('ContributionSheet overlay layering (ACT-SG4-1)', () => {
  it('sheet z-index class is above every other component overlay', () => {
    const others = maxZByFile(componentSources);
    // Guard against a broken glob or regex passing with an empty map.
    expect(Object.keys(others).length).toBeGreaterThan(0);

    const sheetZ = maxZ(sheetSrc) as number;
    expect(Number.isFinite(sheetZ)).toBe(true);
    for (const [file, z] of Object.entries(others)) {
      expect(sheetZ, file).toBeGreaterThan(z);
    }
  });
});
