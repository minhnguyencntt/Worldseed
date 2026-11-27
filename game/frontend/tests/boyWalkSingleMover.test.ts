import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { stepBoyWalkX, WALK_SPEED, ARRIVAL_PX } from '../src/phaser/boyWalk';

const SRC_DIR = resolve(__dirname, '..', 'src');

// Every .ts file under game/frontend/src, as [path relative to src (posix separators), file text].
function readSourceFiles(dir: string = SRC_DIR): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...readSourceFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      out.push([relative(SRC_DIR, full).split('\\').join('/'), readFileSync(full, 'utf8')]);
    }
  }
  return out;
}

// Given the deleted walk modules, When every source file is scanned, Then none of their names appear in source text.
describe('frontend source has no references to the deleted walk modules', () => {
  it('no file under game/frontend/src imports boyWalkController, boyWalkScene, boyWalkTo, boyWalkUpdate or stepTowards', () => {
    const forbidden = /boyWalkController|boyWalkScene|boyWalkTo|boyWalkUpdate|stepTowards/;
    const hits = readSourceFiles()
      .filter(([, text]) => forbidden.test(text))
      .map(([file]) => file);
    expect(hits).toEqual([]);
  });
});

// Given the single mover rule, When every source file is scanned for boy.x assignments, Then only boyWalk.ts assigns boy.x.
describe('boy.x writers in frontend source', () => {
  it('only boyWalk.ts assigns boy.x', () => {
    const writer = /boy\.x\s*=/;
    const writers = readSourceFiles()
      .filter(([, text]) => writer.test(text))
      .map(([file]) => file);
    expect(writers).toEqual(['phaser/boyWalk.ts']);
  });
});

// Given the single boy walk mover in boyWalk.ts, When it steps boy.x, Then it advances at WALK_SPEED and stops within ARRIVAL_PX.
describe('stepBoyWalkX (single mover in boyWalk.ts)', () => {
  it('advances boy.x by WALK_SPEED px per elapsed second toward the target', () => {
    // stepBoyWalkX takes elapsed seconds and applies WALK_SPEED internally: 1 s at 60 px/s moves 60 px.
    expect(WALK_SPEED).toBe(60);
    expect(stepBoyWalkX(0, 100, 1)).toBe(60);
  });

  it('stops at the target once the remaining distance fits in one step', () => {
    const x = stepBoyWalkX(98, 100, 1);
    expect(Math.abs(100 - x)).toBeLessThanOrEqual(ARRIVAL_PX);
    expect(x).toBe(100);
  });

  it('arrival tolerance is 4 px', () => {
    expect(ARRIVAL_PX).toBe(4);
  });
});
