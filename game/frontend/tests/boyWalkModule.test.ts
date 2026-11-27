import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import { startBoyWalk, WALK_SPEED_PX_PER_S, ARRIVAL_PX } from '../src/phaser/boyWalk';
import type { SceneObject } from '@game/entities/SceneObject';
import { countLines, overLimit } from '../src/lib/sourceSize';

// Arrival applies the object action; the store and content are external to the walk, so the action runner is a fake.
vi.mock('../src/runtime/objectActions', () => ({ performObjectAction: vi.fn(() => []) }));

type WalkScene = Parameters<typeof startBoyWalk>[0];

// Fake Phaser scene: the boy's walkTo is the tween boundary. The fake tween moves the boy at WALK_SPEED_PX_PER_S
// on a fake clock and fires onArrive once when its duration has elapsed.
function fakeWalkScene(startX: number) {
  let now = 0;
  let tween: { fromX: number; toX: number; startMs: number; durationMs: number; onArrive: () => void } | null = null;
  const boy = {
    x: startX,
    facing: 'right' as 'left' | 'right',
    walkTo: vi.fn((toX: number, onArrive: () => void) => {
      const durationMs = (Math.abs(toX - boy.x) / WALK_SPEED_PX_PER_S) * 1000;
      tween = { fromX: boy.x, toX, startMs: now, durationMs, onArrive };
    }),
  };
  const scene: WalkScene = { boy, session: { seq: 0 } };
  // Advances the fake clock by ms and moves the boy along the active tween; completion fires once.
  function advance(ms: number) {
    now += ms;
    if (!tween) return;
    const elapsed = now - tween.startMs;
    if (elapsed >= tween.durationMs) {
      boy.x = tween.toX;
      const done = tween;
      tween = null;
      done.onArrive();
      return;
    }
    const progress = elapsed / tween.durationMs;
    boy.x = tween.fromX + (tween.toX - tween.fromX) * progress;
  }
  return { scene, boy, advance };
}

// A walk target object as the scene passes it: only the spec fields the walk reads (id, position, actions).
function walkTarget(id: string, x: number): SceneObject {
  return { spec: { id, position: { x, y: 0 }, actions: [{ id: 'inspect' }] } } as unknown as SceneObject;
}

describe('boy walk speed and arrival through startBoyWalk', () => {
  it('walk_advances_at_walk_speed: Given a boy at x 0 and a target at x 120, When 1000 ms pass on the fake clock, Then the boy is at x 60 within 0.5 px', () => {
    const { scene, boy, advance } = fakeWalkScene(0);

    startBoyWalk(scene, walkTarget('bed', 120), vi.fn());
    advance(1000);

    expect(WALK_SPEED_PX_PER_S).toBe(60);
    expect(Math.abs(boy.x - 60)).toBeLessThanOrEqual(0.5);
  });

  it('stops_within_arrival_px: Given a boy at x 0 and a target at x 40, When the fake clock runs until onArrive fires, Then the boy is within ARRIVAL_PX of 40 and onArrive ran exactly once', () => {
    const { scene, boy, advance } = fakeWalkScene(0);
    const onArrive = vi.fn();

    startBoyWalk(scene, walkTarget('bed', 40), onArrive);
    let ticks = 0;
    while (onArrive.mock.calls.length === 0 && ticks < 1000) {
      advance(16);
      ticks++;
    }
    advance(1000);

    expect(ARRIVAL_PX).toBe(4);
    expect(Math.abs(boy.x - 40)).toBeLessThanOrEqual(ARRIVAL_PX);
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

describe('no legacy walk module references under game/frontend/src', () => {
  it('Given every source file under game/frontend/src, When scanned for the deleted walk names, Then boyWalkScene.ts is absent from src/phaser, the five legacy walk names appear nowhere as identifiers, and boyX and boyFacing are neither exported, imported nor called', () => {
    const srcDir = resolve(__dirname, '../src');
    const phaserDir = resolve(srcDir, 'phaser');
    // The deleted legacy module must not exist.
    expect(existsSync(resolve(phaserDir, 'boyWalkScene.ts'))).toBe(false);

    const legacyIdentifiers = ['boyWalkTo', 'boyWalkUpdate', 'boyWalkSelect', 'takeBoyArrival', 'boyWalkSetTarget'];
    // boyX and boyFacing may exist as local names; they fail only as exports, imports or calls.
    // Export forms: `export const|let|var|function|class|type|interface boyX`, `export { ... boyX ... }`, `import { ... boyX ... }`, or a call `boyX(`.
    const exportedOrCalled = (name: string) =>
      new RegExp(
        `\\bexport\\s+(?:(?:const|let|var|function\\*?|class|type|interface|enum|async\\s+function)\\s+)?${name}\\b` +
          `|\\bexport\\s*\\{[^}]*\\b${name}\\b|\\bimport\\s*\\{[^}]*\\b${name}\\b|\\b${name}\\s*\\(`,
      );
    const hits = sourceFilesUnder(srcDir).flatMap((file) => {
      const text = readFileSync(file, 'utf8');
      const legacyWord = legacyIdentifiers
        .filter((name) => new RegExp(`\\b${name}\\b`).test(text))
        .map((name) => `${file}: ${name}`);
      const moduleRef = text.includes('boyWalkScene') ? [`${file}: boyWalkScene`] : [];
      const exportedNames = ['boyX', 'boyFacing']
        .filter((name) => exportedOrCalled(name).test(text))
        .map((name) => `${file}: ${name}`);
      return [...legacyWord, ...moduleRef, ...exportedNames];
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
