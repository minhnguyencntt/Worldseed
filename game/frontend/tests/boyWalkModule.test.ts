import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import * as walk from '../src/phaser/boyWalk';
import type { BoyWalkScene } from '../src/phaser/boyWalk';
import type { SceneObject } from '@game/entities/SceneObject';
import { countLines, overLimit } from '../src/lib/sourceSize';

// Arrival applies the object action; the store and content are external to the walk, so the action runner is a fake.
vi.mock('../src/runtime/objectActions', () => ({ performObjectAction: vi.fn(() => []) }));

// UNIT-410: boyWalk.ts owns the walk start; the deleted boyWalkScene.ts no longer exports it (REQ-203).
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

});

// Fake scene: the boy's walkTo is the engine boundary; the test keeps its completion so it can fire it as a tween would.
function fakeWalkScene(startX: number) {
  let completion: (() => void) | undefined;
  const boy = {
    x: startX,
    facing: 'right' as walk.WalkFacing,
    walkTo: vi.fn((_toX: number, onArrive: () => void) => { completion = onArrive; }),
  };
  const scene: BoyWalkScene = { boy, session: walk.createBoyWalkSession() };
  return { scene, boy, finishTween: () => completion?.() };
}

// A walk target object as the scene passes it: only the spec fields the walk reads (id, position, actions).
function walkTarget(id: string, x: number): SceneObject {
  return { spec: { id, position: { x, y: 0 }, actions: [{ id: 'inspect' }] } } as unknown as SceneObject;
}

describe('walk arrival fires once through startBoyWalk', () => {
  it('Given a boy at x 0 and a target at x 120, When the walk steps to arrival and the tween completes, Then onArrive is called once and the boy is within ARRIVAL_PX of 120', () => {
    const { scene, boy, finishTween } = fakeWalkScene(0);
    const onArrive = vi.fn();

    walk.startBoyWalk(scene, walkTarget('bed', 120), onArrive);

    let frames = 0;
    while (boy.x !== 120 && frames < 1000) {
      boy.x = walk.stepBoyWalkX(boy.x, 120, 1 / 60);
      frames++;
    }
    finishTween();

    expect(onArrive).toHaveBeenCalledTimes(1);
    expect(Math.abs(boy.x - 120)).toBeLessThanOrEqual(walk.ARRIVAL_PX);
  });

  it('Given a walk that already arrived, When the tween reports completion again, Then onArrive is not called a second time', () => {
    const { scene, boy, finishTween } = fakeWalkScene(0);
    const onArrive = vi.fn();

    walk.startBoyWalk(scene, walkTarget('bed', 120), onArrive);
    boy.x = 120;
    finishTween();
    finishTween();

    expect(onArrive).toHaveBeenCalledTimes(1);
  });
});

// UNIT-495: the deleted walk module and its unused exports must not be referenced anywhere under game/frontend/src.
function sourceFilesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) return sourceFilesUnder(full);
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  });
}

describe('no_legacy_walk_exports: no legacy walk module references under game/frontend/src', () => {
  it('Given every source file under game/frontend/src, When scanned for the deleted walk names, Then none contains boyWalkScene, boyX( or boyFacing(', () => {
    const srcDir = resolve(__dirname, '../src');
    const forbidden = ['boyWalkScene', 'boyX(', 'boyFacing('];
    const hits = sourceFilesUnder(srcDir).flatMap((file) => {
      const text = readFileSync(file, 'utf8');
      return forbidden.filter((name) => text.includes(name)).map((name) => `${file}: ${name}`);
    });
    expect(hits).toEqual([]);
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
