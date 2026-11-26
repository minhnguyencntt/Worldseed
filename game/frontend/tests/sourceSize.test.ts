import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { countLines, overLimit } from '../src/lib/sourceSize';

// Line budget for the Phaser boy character modules (REQ-178).
const MAX_LINES = 200;

// Source files under the line guard for this unit, relative to game/frontend.
const GUARDED_FILES = ['src/phaser/characters.ts', 'src/phaser/boyAnimations.ts'];

function linesOf(relativePath: string): { path: string; lines: number } {
  const text = readFileSync(resolve(__dirname, '..', relativePath), 'utf8');
  return { path: relativePath, lines: countLines(text) };
}

describe('no source file exceeds 200 lines', () => {
  it('characters.ts and boyAnimations.ts are each at or under 200 lines', () => {
    // Scenario: Given the boy character modules on disk, When their line counts are read, Then each is at or under 200 lines.
    const measured = GUARDED_FILES.map(linesOf);
    for (const file of measured) {
      expect(file.lines, `${file.path} line count`).toBeLessThanOrEqual(MAX_LINES);
    }
    expect(overLimit(measured, MAX_LINES)).toEqual([]);
  });
});
