import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import * as walk from '../src/phaser/boyWalk';

// boyWalkController.ts was deleted (UNIT-469), so it exports nothing. The check reads its source text
// and treats a missing file as exporting no speed or arrival constant.
const PHASER_DIR = resolve(__dirname, '..', 'src', 'phaser');
const CONTROLLER_FILE = join(PHASER_DIR, 'boyWalkController.ts');

function exportedNames(file: string): string[] {
  if (!existsSync(file)) return [];
  const text = readFileSync(file, 'utf8');
  const names: string[] = [];
  for (const m of text.matchAll(/\bexport\s+(?:async\s+)?(?:const|let|var|function\*?|class|type|interface)\s+([A-Za-z_$][\w$]*)/g)) {
    names.push(m[1]);
  }
  for (const m of text.matchAll(/\bexport\s*\{([^}]*)\}/g)) {
    for (const part of m[1].split(',')) {
      const name = part.trim().split(/\s+as\s+/).pop();
      if (name) names.push(name);
    }
  }
  return names;
}

describe('boyWalk constants', () => {
  it('exports WALK_SPEED_PX_PER_S as 60 px per second', () => {
    // Given boyWalk.ts, When WALK_SPEED_PX_PER_S is read, Then it is 60.
    expect(walk.WALK_SPEED_PX_PER_S).toBe(60);
  });

  it('exports ARRIVAL_PX as 4 px', () => {
    // Given boyWalk.ts, When ARRIVAL_PX is read, Then it is 4.
    expect(walk.ARRIVAL_PX).toBe(4);
  });

  it('does not export the removed WALK_SPEED alias', () => {
    // Given boyWalk.ts, When its exports are read, Then the alias WALK_SPEED is absent.
    expect('WALK_SPEED' in walk).toBe(false);
  });

  it('does not export a speed or arrival constant from boyWalkController.ts', () => {
    // Given boyWalkController.ts, When its exports are read, Then neither WALK_SPEED_PX_PER_S nor ARRIVAL_PX is exported.
    const names = exportedNames(CONTROLLER_FILE);
    expect(names).not.toContain('WALK_SPEED_PX_PER_S');
    expect(names).not.toContain('ARRIVAL_PX');
  });
});
