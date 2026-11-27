import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import * as walk from '../src/phaser/boyWalk';
import * as scene from '../src/phaser/boyWalkScene';
import { countLines, overLimit } from '../src/lib/sourceSize';

// UNIT-410: boyWalk.ts owns the walk start; boyWalkScene.ts no longer exports it (REQ-203).
describe('boyWalk module ownership of the walk start', () => {
  it('Given boyWalk.ts, When imported, Then startBoyWalk is exported and startSceneWalk and walkThenAct are not', () => {
    // REQ-207: startBoyWalk is the one walk start; the scene-only and walkThenAct entries are gone.
    expect(typeof walk.startBoyWalk).toBe('function');
    expect('startSceneWalk' in walk).toBe(false);
    expect('walkThenAct' in walk).toBe(false);
  });

  it('Given boyWalk.ts, When imported, Then createBoyWalkSession and cancelBoyWalk are functions', () => {
    expect(typeof walk.createBoyWalkSession).toBe('function');
    expect(typeof walk.cancelBoyWalk).toBe('function');
  });

  it('Given boyWalkScene.ts, When imported, Then it exports none of startSceneWalk, createBoyWalkSession or cancelBoyWalk', () => {
    expect('startSceneWalk' in scene).toBe(false);
    expect('createBoyWalkSession' in scene).toBe(false);
    expect('cancelBoyWalk' in scene).toBe(false);
  });
});

// REQ-203: every file under game/frontend/src/phaser stays at or under 200 lines.
describe('source line budget for src/phaser', () => {
  it('Given every file under src/phaser, When line counts are read, Then each is at or under 200 lines', () => {
    const dir = resolve(__dirname, '../src/phaser');
    const measured = readdirSync(dir)
      .filter((name) => /\.(ts|tsx)$/.test(name))
      .map((name) => ({
        path: `src/phaser/${name}`,
        lines: countLines(readFileSync(resolve(dir, name), 'utf8')),
      }));
    expect(overLimit(measured, 200)).toEqual([]);
  });
});
