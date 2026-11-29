import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoyWalkDeps, BoyWalkScene } from '../src/phaser/boyWalk';
import type { SceneObject } from '@game/entities/SceneObject';

// Phaser is mocked: boyWalk.ts only type-imports it, so the mock keeps any runtime import inert.
vi.mock('phaser', () => ({ default: { Scene: class {} } }));

// performObjectAction is the external action dispatcher: mocked as a spy so the test only observes the calls.
vi.mock('../src/runtime/objectActions', () => ({ performObjectAction: vi.fn() }));

import { performObjectAction } from '../src/runtime/objectActions';
import { ARRIVAL_PX, advanceBoyWalk, getPendingWalk, startBoyWalk } from '../src/phaser/boyWalk';

// One update every 500 ms: the boy moves 30 px per update at 60 px per second, so the walk from x 40 to x 120
// goes 40 -> 70 -> 100 -> 120. Arrival (within 4 px) is first reported on the update that lands on x 120.
const TICK_MS = 500;

beforeEach(() => {
  vi.mocked(performObjectAction).mockClear();
});

// A fake boy: walkTo stores the walk, and the test steps the real scene through advanceBoyWalk (the single mover).
function makeBoy(startX: number) {
  const state: { arrive: (() => void) | null; tick: ((dtMs: number) => void) | null } = { arrive: null, tick: null };
  const boy: BoyWalkDeps & { x: number } = {
    x: startX,
    facing: 'right',
    walkTo(_toX: number, onArrive: () => void) {
      state.arrive = onArrive;
      state.tick = (dtMs) => advanceBoyWalk(scene, dtMs / 1000);
    },
  };
  // The character layer records each clip request together with the boy's x at that moment.
  const clips: Array<{ clip: string; xAtPlay: number }> = [];
  const characters = {
    play: vi.fn((_target: string, name: string) => {
      clips.push({ clip: name, xAtPlay: boy.x });
    }),
  };
  const scene = { boy, session: { seq: 0 }, characters } as unknown as BoyWalkScene;
  return { boy, state, scene, clips };
}

describe('arrival at an object runs no object action', () => {
  it('calls performObjectAction zero times before, at and after the boy reaches x 120', () => {
    // Scenario: Given the boy at x 40 and a bed whose walkTargetX is 120,
    // When the walk runs to arrival and one extra update follows, Then performObjectAction is never called.
    const { boy, state, scene, clips } = makeBoy(40);
    const bed = { spec: { id: 'bed', position: { x: 120 }, actions: [{ id: 'sit' }] } } as unknown as SceneObject;
    const onArrive = vi.fn();

    startBoyWalk(scene, bed, onArrive);
    // The walk clip is requested before the first boy.x write: the boy is still at x 40 when it plays.
    expect(clips[0]).toEqual({ clip: 'walk-right', xAtPlay: 40 });
    expect(boy.x).toBe(40);
    expect(state.tick).not.toBeNull();
    const tick = state.tick as (dtMs: number) => void;

    tick(TICK_MS); // x 70
    tick(TICK_MS); // x 100
    expect(boy.x).toBe(100);
    expect(performObjectAction).toHaveBeenCalledTimes(0);

    tick(TICK_MS); // x 120: arrival
    expect(boy.x).toBe(120);
    expect(Math.abs(boy.x - 120)).toBeLessThanOrEqual(ARRIVAL_PX);
    expect(performObjectAction).toHaveBeenCalledTimes(0);
    expect(onArrive).toHaveBeenCalledTimes(1);

    tick(TICK_MS); // extra update after arrival
    expect(performObjectAction).toHaveBeenCalledTimes(0);
  });

  it('does not call performObjectAction when the same arrival is reported a second time', () => {
    // Scenario: Given a walk that has already arrived at x 120,
    // When the arrival callback is reported again, Then performObjectAction is still called 0 times.
    const { boy, state, scene } = makeBoy(40);
    const bed = { spec: { id: 'bed', position: { x: 120 }, actions: [{ id: 'sit' }] } } as unknown as SceneObject;

    startBoyWalk(scene, bed, vi.fn());
    const tick = state.tick as (dtMs: number) => void;
    tick(TICK_MS);
    tick(TICK_MS);
    tick(TICK_MS);
    expect(performObjectAction).toHaveBeenCalledTimes(0);

    (state.arrive as () => void)();
    expect(performObjectAction).toHaveBeenCalledTimes(0);
  });
});

describe('new: floor walk plays walk clips, never interact, idles on arrival', () => {
  it('a walk right then a walk left plays walk-right then idle facing right, and walk-left then idle facing left, never interact', () => {
    // Given a walk right from x 40 to x 120 and then a walk left from x 120 to x 40, each stepped to arrival,
    // When the clips are recorded, Then the clips are walk-right, idle (x 120, facing right),
    // then walk-left, idle (x 40, facing left), with no interact clip and no idle clip while x is changing.
    const right = makeBoy(40);
    startBoyWalk(right.scene, 120, vi.fn());
    const rightTick = right.state.tick as (dtMs: number) => void;
    for (let i = 0; i < 10 && right.boy.x !== 120; i++) rightTick(TICK_MS);
    expect(right.clips.map((c) => c.clip)).toEqual(['walk-right', 'idle']);
    expect(right.clips[0]).toEqual({ clip: 'walk-right', xAtPlay: 40 });
    expect(right.clips[1]).toEqual({ clip: 'idle', xAtPlay: 120 });
    expect(right.boy.facing).toBe('right');

    const left = makeBoy(120);
    startBoyWalk(left.scene, 40, vi.fn());
    const leftTick = left.state.tick as (dtMs: number) => void;
    for (let i = 0; i < 10 && left.boy.x !== 40; i++) leftTick(TICK_MS);
    expect(left.clips.map((c) => c.clip)).toEqual(['walk-left', 'idle']);
    expect(left.clips[0]).toEqual({ clip: 'walk-left', xAtPlay: 120 });
    expect(left.clips[1]).toEqual({ clip: 'idle', xAtPlay: 40 });
    expect(left.boy.facing).toBe('left');
    expect(left.clips.some((c) => c.clip === 'interact')).toBe(false);
  });
});

describe('new: click within ARRIVAL_PX starts no walk', () => {
  it('a floor click within ARRIVAL_PX of the boy leaves boy.x, the clip and the pending walk unchanged and never calls back', () => {
    // Scenario: Given the boy idle at x 100,
    // When a floor click targets x 100 + ARRIVAL_PX, Then boy.x stays 100, no clip is played,
    // no walk is pending and the arrival callback is never called.
    const { boy, scene, clips } = makeBoy(100);
    const onArrive = vi.fn();

    startBoyWalk(scene, 100 + ARRIVAL_PX, onArrive);

    expect(boy.x).toBe(100);
    expect(clips).toEqual([]);
    expect(getPendingWalk(scene)).toBeUndefined();
    expect(onArrive).not.toHaveBeenCalled();
  });
});
