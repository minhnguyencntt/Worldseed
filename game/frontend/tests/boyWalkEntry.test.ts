import { describe, it, expect, vi } from 'vitest';

// Phaser is an external dependency of boyWalk.ts's import graph; mock it so the module loads without a browser.
vi.mock('phaser', () => ({ default: {}, Scene: class {}, GameObjects: {} }));

import * as walk from '../src/phaser/boyWalk';
import { phaserToReact } from '../src/phaser/events';
import { createSpyStepper } from './helpers/fakeWalk';

// UNIT-414 (REQ-204): boyWalk.ts exposes exactly one walk start entry point.
describe('boyWalk.ts walk start entry point', () => {
  it('exports_one_walk_entry_point: Given boyWalk.ts, When imported, Then startBoyWalk is a function taking three parameters', () => {
    const startBoyWalk = walk.startBoyWalk;
    expect(typeof startBoyWalk).toBe('function');
    expect(startBoyWalk.length).toBe(4);
  });

  it('exports_one_walk_entry_point: Given boyWalk.ts, When imported, Then no other walk start helper is exported', () => {
    expect('walkThenAct' in walk).toBe(false);
    expect('startSceneWalk' in walk).toBe(false);
  });
});

describe('startBoyWalk with four arguments', () => {
  it('startBoyWalk with all four arguments starts the walk and fires onArrive', () => {
    // Scenario: Given a fake scene with boy.x 100, When startBoyWalk gets scene, target 200, onArrive and targetY and the walk advances 5 s, Then walkStart is emitted and onArrive fires once.
    const scene = {
      boy: { x: 100, y: 200, facing: 'right' as const, walkTo: vi.fn() },
      session: { seq: 0 },
      stepper: { tick: vi.fn(), stop: vi.fn() },
      characters: { play: vi.fn() },
    } as unknown as walk.BoyWalkScene;
    const started = vi.fn();
    const off = phaserToReact.on('walkStart', started);
    const onArrive = vi.fn();
    walk.startBoyWalk(scene, 200, onArrive, 220);
    walk.advanceBoyWalk(scene, 5);
    off?.();
    expect(started).toHaveBeenCalled();
    expect(onArrive).toHaveBeenCalledTimes(1);
    expect(scene.boy.x).toBe(200);
  });

  it('startBoyWalk with four arguments starts the walk and fires onArrive on arrival', () => {
    // Scenario: Given a fake scene with boy.x 100, When startBoyWalk gets scene, target 200, onArrive and targetY 220, Then the walk is pending and onArrive is not called; after advancing to arrival onArrive fires once.
    const scene = {
      boy: { x: 100, y: 200, facing: 'right' as const, walkTo: vi.fn() },
      session: walk.createBoyWalkSession(),
      stepper: createSpyStepper(),
      characters: { play: vi.fn() },
    } as unknown as walk.BoyWalkScene;
    const onArrive = vi.fn();
    const started = vi.fn();
    const off = phaserToReact.on('walkStart', started);
    walk.startBoyWalk(scene, 200, onArrive, 220);
    off?.();
    expect(started).toHaveBeenCalledTimes(1);
    expect(scene.boy.walkTo).toHaveBeenCalled();
    expect(onArrive).not.toHaveBeenCalled();
    for (let i = 0; i < 20 && scene.boy.x !== 200; i++) walk.advanceBoyWalk(scene, 5);
    expect(scene.boy.x).toBe(200);
    expect(onArrive).toHaveBeenCalledTimes(1);
  });

  it('clampFloorX holds the floor range', () => {
    // Scenario: Given an x outside 0..480, When clampFloorX runs, Then it is clamped to FLOOR_MIN_X..FLOOR_MAX_X.
    expect(walk.clampFloorX(600)).toBe(walk.FLOOR_MAX_X);
    expect(walk.clampFloorX(-5)).toBe(walk.FLOOR_MIN_X);
  });
});
