import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Characters } from '../src/phaser/characters';
import type { BoyWalkScene, BoyWalkDeps } from '../src/phaser/boyWalk';
import type { ObjectBounds } from '../src/phaser/events';
import type { SceneObject } from '@game/entities/SceneObject';

// Phaser is mocked: boyWalk.ts only type-imports it, so the mock keeps any runtime import inert.
vi.mock('phaser', () => ({ default: { Scene: class {} } }));

import {
  getPendingWalk,
  selectPendingWalk,
  startBoyWalk,
} from '../src/phaser/boyWalk';

// The clock is faked: the boy's walk arrival is driven by advanceArrival, not by real time.
beforeEach(() => {
  vi.useFakeTimers();
});

interface FakeScene extends BoyWalkScene {
  pendingArrival: (() => void) | null;
  arrive: (id: string) => boolean;
  advanceArrival(): void;
}

// A fake scene with a fake boy whose walkTo stores the arrival callback so the test can trigger it.
function makeFakeScene(arrive: (id: string) => boolean): FakeScene {
  let pendingArrival: (() => void) | null = null;
  const boy: BoyWalkDeps = {
    x: 0,
    facing: 'right',
    walkTo(_toX: number, onArrive: () => void) {
      pendingArrival = onArrive;
    },
  };
  const characters = {
    walkTo: vi.fn(),
    interactThenIdle: vi.fn(),
    play: vi.fn(),
  } as unknown as Characters;
  const scene = {
    boy,
    session: { seq: 0 },
    characters: () => characters,
    target: () => ({ id: 'bed', x: 120 }),
    setWalking: vi.fn(),
    arrive,
    get pendingArrival() {
      return pendingArrival;
    },
    advanceArrival() {
      const fire = pendingArrival;
      pendingArrival = null;
      fire?.();
    },
  };
  return scene as unknown as FakeScene;
}

describe('boyWalk pending walk target', () => {
  it('pending_target_set_then_cleared_on_arrival: the pending target is the clicked object and is cleared after arrival', () => {
    // Scenario: Given a walk selected to the bed, When the walk starts, Then the pending target is the bed.
    // Scenario: When the arrival callback runs, Then the pending target is cleared and the arrival spy ran once.
    const bounds: ObjectBounds = { x: 100, y: 50, width: 40, height: 40 } as ObjectBounds;
    const spy = vi.fn(() => true);
    const scene = makeFakeScene(spy);

    selectPendingWalk(scene, 'bed', bounds);
    // The bed object as startBoyWalk receives it: a SceneObject whose spec gives the walk target x.
    const bed = { spec: { id: 'bed', position: { x: 120 } } } as unknown as SceneObject;
    startBoyWalk(scene, bed, () => scene.arrive('bed'));

    expect(getPendingWalk(scene)?.id).toBe('bed');

    scene.advanceArrival();

    expect(getPendingWalk(scene)).toBeUndefined();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith('bed');
  });
});
