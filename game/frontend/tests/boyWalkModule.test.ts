import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import * as boyWalk from '../src/phaser/boyWalk';
import { startBoyWalk, cancelBoyWalk, advanceBoyWalk, WALK_SPEED_PX_PER_S, ARRIVAL_PX } from '../src/phaser/boyWalk';
import type { SceneObject } from '@game/entities/SceneObject';
import { createStepper } from '../src/phaser/stepSounds';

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
  const scene: WalkScene = { boy, session: { seq: 0 }, stepper: createStepper() };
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

  it('stops_within_arrival_px: Given a boy at x 0 and a target at x 40, When the fake clock runs until onArrive fires, Then the boy is within ARRIVAL_PX of its side stop x 34 (6 px left of 40) and onArrive ran exactly once', () => {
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
    expect(Math.abs(boy.x - 34)).toBeLessThanOrEqual(ARRIVAL_PX);
    expect(onArrive).toHaveBeenCalledTimes(1);
  });
});

// UNIT-544: exports and walk behaviour of boyWalk.ts after the second mover was removed.
// The fake scene's walkTo only records the call; the boy moves through advanceBoyWalk, the same per-frame mover BootScene.update calls.
function clockWalkScene(startX: number) {
  const boy = {
    x: startX,
    facing: 'right' as 'left' | 'right',
    walkTo: vi.fn((_toX: number, _onArrive: () => void) => undefined),
  };
  const scene: WalkScene = { boy, session: { seq: 0 }, stepper: createStepper() };
  function tick(ms: number) {
    advanceBoyWalk(scene, ms / 1000);
  }
  return { scene, boy, tick };
}

describe('boyWalk.ts exports and startBoyWalk / cancelBoyWalk behaviour', () => {
  it('exports_only_startBoyWalk_and_cancelBoyWalk: boyWalk exports only startBoyWalk and cancelBoyWalk as walk movers', () => {
    // Given the module exports of boyWalk.ts, Then the removed second mover is not among its keys.
    expect(Object.keys(boyWalk)).not.toContain('createBoyWalkController');
    expect(Object.keys(boyWalk)).not.toContain('stepTowards');
    // And the kept walk API is still exported.
    expect(Object.keys(boyWalk)).toContain('startBoyWalk');
    expect(Object.keys(boyWalk)).toContain('cancelBoyWalk');
  });

  it('constants_unchanged: WALK_SPEED_PX_PER_S is 60 and ARRIVAL_PX is 4', () => {
    // Given boyWalk.ts is loaded, When its walk constants are read, Then speed is 60 px/s and arrival tolerance is 4 px.
    expect(boyWalk.WALK_SPEED_PX_PER_S).toBe(60);
    expect(boyWalk.ARRIVAL_PX).toBe(4);
  });

  it('startBoyWalk_arrives: Given a boy at x 100 and a numeric target at x 200, When the clock ticks 16.67 ms until arrival, Then the boy is within ARRIVAL_PX of 200, onArrive ran once, and the elapsed time is about 100 / 60 s', () => {
    const { scene, boy, tick } = clockWalkScene(100);
    const onArrive = vi.fn();

    startBoyWalk(scene, 200, onArrive);
    let elapsedMs = 0;
    while (onArrive.mock.calls.length === 0 && elapsedMs < 10_000) {
      tick(16.67);
      elapsedMs += 16.67;
    }

    expect(Math.abs(boy.x - 200)).toBeLessThanOrEqual(ARRIVAL_PX);
    expect(onArrive).toHaveBeenCalledTimes(1);
    // Arrival counts within ARRIVAL_PX, so the walk ends up to ARRIVAL_PX / speed earlier than 100 / 60 s; one tick of slack on top.
    const arrivalWindowMs = (ARRIVAL_PX / WALK_SPEED_PX_PER_S) * 1000 + 16.67;
    expect(Math.abs(elapsedMs - (100 / 60) * 1000)).toBeLessThanOrEqual(arrivalWindowMs);
  });

  it('cancelBoyWalk_stops: Given a walk from x 100 to x 200 that has run for 5 ticks, When cancelBoyWalk is called on the scene session and 60 more ticks pass, Then boy.x does not change and onArrive never runs', () => {
    const { scene, boy, tick } = clockWalkScene(100);
    const onArrive = vi.fn();

    startBoyWalk(scene, 200, onArrive);
    for (let i = 0; i < 5; i++) tick(16.67);
    cancelBoyWalk(scene.session);
    const xAtCancel = boy.x;
    for (let i = 0; i < 60; i++) tick(16.67);

    expect(boy.x).toBe(xAtCancel);
    expect(onArrive).not.toHaveBeenCalled();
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
