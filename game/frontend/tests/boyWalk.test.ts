import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createFakeWalk, createSpyStepper } from './helpers/fakeWalk';
import { audioStarts, installFakeAudio, removeFakeAudio } from './helpers/fakeAudio';
import { play } from '../src/runtime/sfx';
import { performObjectAction } from '../src/runtime/objectActions';
import { useUiStore } from '../src/store/uiStore';
import { useSessionStore } from '../src/store/sessionStore';

vi.mock('../src/runtime/objectActions', () => ({ performObjectAction: vi.fn() }));
// play is spied but keeps its real sound-off gate; the audio output below is the faked external dependency.
vi.mock('../src/runtime/sfx', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/runtime/sfx')>();
  return { ...actual, play: vi.fn(actual.play) };
});

// BootScene's walk test replaces startBoyWalk with a spy that still runs the real mover, so the other
// tests in this file keep exercising the real boyWalk.ts behaviour.
vi.mock('../src/phaser/boyWalk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/phaser/boyWalk')>();
  return { ...actual, startBoyWalk: vi.fn(actual.startBoyWalk) };
});
// Phaser is replaced at the module boundary: BootScene only needs Phaser.Scene as a base class.
vi.mock('phaser', () => ({
  default: { Scene: class {}, Animations: { Events: { ANIMATION_COMPLETE: 'animationcomplete' } } },
}));
import { BootScene } from '../src/phaser/BootScene';
import { createCharacters } from '../src/phaser/characters';
import {
  ARRIVAL_PX,
  SIDE_GAP_PX,
  FLOOR_MAX_X,
  FLOOR_MIN_X,
  WALK_SPEED_PX_PER_S,
  clampFloorX,
  sideStopX,
  chooseWalkAnimation,
  advanceBoyWalk,
  arriveWalkAt,
  cancelBoyWalk,
  clearPendingWalk,
  createBoyWalkSession,
  startBoyWalk,
  stepBoyWalkX,
  stepWalk,
  playArrivalInteract,
  getPendingWalk,
  selectPendingWalk,
  setPendingWalkX,
  type BoyWalkScene,
  type WalkFacing,
} from '../src/phaser/boyWalk';

// A fake target object: startBoyWalk reads only the spec position for the walk x.
function fakeTarget(x: number) {
  return { spec: { id: 'fake-object', position: { x, y: 0 } } } as unknown as Parameters<typeof startBoyWalk>[1];
}

// A fake scene whose boy walkTo keeps the arrival callback, so the test decides when the walk arrives.
// runUntilArrival is a fake clock: it steps the boy toward the walk target in 1000 ms ticks, then fires the arrival.
function fakeWalkScene(startX = 0) {
  const walk = { toX: null as number | null, onArrive: null as (() => void) | null };
  const boy = {
    x: startX,
    facing: 'right' as WalkFacing,
    walkTo: vi.fn((toX: number, onArrive: () => void) => {
      walk.toX = toX;
      walk.onArrive = onArrive;
    }),
  };
  const stepper = createSpyStepper();
  const scene: BoyWalkScene = { boy, session: { seq: 0 }, stepper };
  const runUntilArrival = () => {
    for (let i = 0; i < 100 && walk.toX !== null && boy.x !== walk.toX; i++) {
      boy.x = stepWalk(boy.x, walk.toX, 1000);
    }
    walk.onArrive?.();
  };
  return { scene, boy, walk, runUntilArrival, stepper };
}


describe('chooseWalkAnimation boundary distances', () => {
  it.each([
    [0, 4, 'left', { animation: 'idle', facing: 'left' }],
    [0, 5, 'left', { animation: 'walk-right', facing: 'right' }],
    [10, 6, 'right', { animation: 'idle', facing: 'right' }],
    [10, 5, 'right', { animation: 'walk-left', facing: 'left' }],
    [0, 4, 'right', { animation: 'idle', facing: 'right' }],
  ] as const)('boyX/targetX boundary %s/%s facing %s', (boyX, targetX, facing, expected) => {
    // Given the boy at boyX facing facing, When the target is targetX,
    // Then the walk animation and facing match the 4 px arrival boundary.
    expect(chooseWalkAnimation(boyX, targetX, facing)).toEqual(expected);
  });

  it('is pure', () => {
    // Given the same boy x, target x and facing, When chooseWalkAnimation is called twice,
    // Then both results equal walk-right facing right, and ARRIVAL_PX is 4.
    const a = chooseWalkAnimation(0, 5, 'left');
    expect(chooseWalkAnimation(0, 5, 'left')).toEqual(a);
    expect(a).toEqual({ animation: 'walk-right', facing: 'right' });
    expect(ARRIVAL_PX).toBe(4);
  });
});

describe('stepBoyWalkX walk speed and overshoot', () => {
  it('moves 60 px per second: one second of stepping advances the boy 60 px', () => {
    // Given the boy at x 0 walking toward x 1000 for 1000 ms (1 s),
    // When stepBoyWalkX is called, Then the boy advances exactly 60 px,
    // and the walk speed constant is 60 px per second with a 4 px arrival distance.
    expect(stepBoyWalkX(0, 1000, 1)).toBe(60);
    expect(WALK_SPEED_PX_PER_S).toBe(60);
    expect(ARRIVAL_PX).toBe(4);
  });

  it('never overshoots: a step that would pass the target lands exactly on it', () => {
    // Given the boy 1 px short of x 60, or 10 px short of x 10 with a 1000 ms (1 s) step,
    // When stepBoyWalkX is called, Then the result is the target itself, not past it.
    expect(stepBoyWalkX(59, 60, 1)).toBe(60);
    expect(stepBoyWalkX(0, 10, 1)).toBe(10);
  });
});

import * as boyWalkModule from '../src/phaser/boyWalk';

// The clock is mocked: every step in these tests uses one fixed 1000 ms interval.
const MOCKED_STEP_MS = 1000;

describe('REQ-2 stepBoyWalkX with a mocked 1000 ms step', () => {
  it('stepBoyWalkX moves 60 px per second', () => {
    // Given the boy at x 0 walking toward x 300 with a mocked 1000 ms (1 s) step,
    // When stepBoyWalkX is called once, Then the returned x is exactly 60.
    expect(stepBoyWalkX(0, 300, MOCKED_STEP_MS / 1000)).toBe(60);
  });

  it('stepBoyWalkX never overshoots a 10 px target', () => {
    // Given the boy at x 0 walking toward x 10 with a mocked 1000 ms (1 s) step,
    // When stepBoyWalkX is called, Then x is 10, and repeated steps keep x at 10.
    let x = stepBoyWalkX(0, 10, MOCKED_STEP_MS / 1000);
    expect(x).toBe(10);
    x = stepBoyWalkX(x, 10, MOCKED_STEP_MS / 1000);
    expect(x).toBe(10);
  });
});

describe('startBoyWalk facing and walk', () => {
  it('startBoyWalk sets facing before first step', () => {
    // Given a fake boy at x 10 facing left and an object at x 40 with a fake walkTo that keeps the target,
    // the side stop is 34 (40 - 6), so the walk is aimed at 34,
    // When startBoyWalk is called, Then facing is 'right' before any step runs and the walk is aimed at 34,
    // and one 100 ms step moves the boy toward 34 (x increases, stays short of 34).
    const fake = fakeWalkScene(10);
    fake.boy.facing = 'left';
    const onArrive = vi.fn();
    startBoyWalk(fake.scene, fakeTarget(40), onArrive);
    expect(fake.boy.facing).toBe('right');
    expect(fake.boy.walkTo).toHaveBeenCalledWith(34, expect.any(Function));
    expect(fake.walk.toX).toBe(34);
    expect(onArrive).not.toHaveBeenCalled();
    fake.boy.x = stepBoyWalkX(fake.boy.x, fake.walk.toX!, 100 / 1000);
    expect(fake.boy.x).toBeGreaterThan(10);
    expect(fake.boy.x).toBeLessThan(34);
  });
});

// A fake object with a click area: startBoyWalk reads its spec id and interaction bounds.
function fakeObjectWithArea(id: string, left: number, width: number) {
  return {
    spec: { id, position: { x: left, y: 0 }, interactionBounds: { x: left, y: 0, width, height: 10 } },
  } as unknown as Parameters<typeof startBoyWalk>[1];
}

describe('REQ-501 object walk stops beside the object, facing it, idle (UNIT-1031)', () => {
  it('stops on the left side of a right-hand object facing right', () => {
    // Given the boy at x 0 and an object whose click area spans x 100 to x 120 (right of the boy),
    // When startBoyWalk targets the object and the walk runs to arrival in 0.1 s steps,
    // Then the boy stops at or left of x 100 within SIDE_GAP_PX, facing 'right', and the last clip is 'idle'.
    const fake = fakeWalkScene(0);
    const play = vi.fn();
    const scene: BoyWalkScene = { ...fake.scene, characters: { play } as unknown as BoyWalkScene['characters'] };
    const left = 100;
    const right = 120;
    const onArrive = vi.fn();

    startBoyWalk(scene, fakeObjectWithArea('lamp', left, right - left), onArrive);
    for (let step = 0; step < 400 && onArrive.mock.calls.length === 0; step++) {
      advanceBoyWalk(scene, 0.1);
    }

    expect(onArrive).toHaveBeenCalledTimes(1);
    expect(fake.boy.x).toBeLessThanOrEqual(left);
    expect(left - fake.boy.x).toBeLessThanOrEqual(SIDE_GAP_PX);
    expect(fake.boy.facing).toBe('right');
    expect(play).toHaveBeenLastCalledWith('boy', 'idle');
  });

  it('stops on the right side of a left-hand object facing left', () => {
    // Given the boy at x 200 and an object whose click area spans x 20 to x 40 (left of the boy),
    // When startBoyWalk targets the object and the walk runs to arrival in 0.1 s steps,
    // Then the boy stops at or right of x 40 within SIDE_GAP_PX, facing 'left', and the last clip is 'idle'.
    const fake = fakeWalkScene(200);
    const play = vi.fn();
    const scene: BoyWalkScene = { ...fake.scene, characters: { play } as unknown as BoyWalkScene['characters'] };
    const left = 20;
    const right = 40;
    const onArrive = vi.fn();

    startBoyWalk(scene, fakeObjectWithArea('desk', left, right - left), onArrive);
    for (let step = 0; step < 400 && onArrive.mock.calls.length === 0; step++) {
      advanceBoyWalk(scene, 0.1);
    }

    expect(onArrive).toHaveBeenCalledTimes(1);
    expect(fake.boy.x).toBeGreaterThanOrEqual(right);
    expect(fake.boy.x - right).toBeLessThanOrEqual(SIDE_GAP_PX);
    expect(fake.boy.facing).toBe('left');
    expect(play).toHaveBeenLastCalledWith('boy', 'idle');
  });
});

describe('UNIT-1019 steady speed, retarget and same-spot click (REQ-496)', () => {
  it('constant speed: 100 px and 400 px walks both advance WALK_SPEED_PX_PER_S * dt on the first step', () => {
    // Given the boy at x 0 and walks to x 100 and to x 400 on separate scenes,
    // When startBoyWalk is called and advanceBoyWalk runs one 0.1 s step,
    // Then both walks move the boy exactly WALK_SPEED_PX_PER_S * 0.1 px.
    const dt = 0.1;
    const short = fakeWalkScene(0);
    startBoyWalk(short.scene, 100, vi.fn());
    advanceBoyWalk(short.scene, dt);
    expect(short.boy.x - 0).toBe(WALK_SPEED_PX_PER_S * dt);

    const long = fakeWalkScene(0);
    startBoyWalk(long.scene, 400, vi.fn());
    advanceBoyWalk(long.scene, dt);
    expect(long.boy.x - 0).toBe(WALK_SPEED_PX_PER_S * dt);
  });

  it('retarget mid-walk: a second click replaces the target from the current boy.x with no jump and switches the clip, and a same-spot click is a no-op', () => {
    // Given the boy at x 0 walking right toward x 200 for two 0.1 s steps,
    // When a second click targets x 0 (left of the boy), Then boy.x is unchanged and the next step moves left from it,
    // and the last played clip is walk-left; When a click lands within ARRIVAL_PX of the boy's x, Then no clip plays and the pending walk is unchanged.
    const dt = 0.1;
    const fake = fakeWalkScene(0);
    const play = vi.fn();
    const scene: BoyWalkScene = { ...fake.scene, characters: { play } as unknown as BoyWalkScene['characters'] };
    const { boy, walk } = fake;

    startBoyWalk(scene, 200, vi.fn());
    expect(play).toHaveBeenLastCalledWith('boy', 'walk-right');
    advanceBoyWalk(scene, dt);
    advanceBoyWalk(scene, dt);
    const x = boy.x;
    expect(x).toBe(WALK_SPEED_PX_PER_S * dt * 2);

    startBoyWalk(scene, 0, vi.fn());
    expect(boy.x).toBe(x);

    advanceBoyWalk(scene, dt);
    expect(boy.x).toBe(x - WALK_SPEED_PX_PER_S * dt);
    expect(play).toHaveBeenLastCalledWith('boy', 'walk-left');
    expect(boy.facing).toBe('left');

    const walkCalls = boy.walkTo.mock.calls.length;
    const toXBefore = walk.toX;
    play.mockClear();
    const here = boy.x;
    startBoyWalk(scene, here + ARRIVAL_PX - 1, vi.fn());
    expect(play).not.toHaveBeenCalled();
    expect(boy.walkTo.mock.calls.length).toBe(walkCalls);
    expect(walk.toX).toBe(toXBefore);
  });
});

describe('boyWalk module exports', () => {
  it('exports 60 px per second and 4 px arrival', () => {
    // Given the boyWalk module, When WALK_SPEED_PX_PER_S and ARRIVAL_PX are read,
    // Then the walk speed is 60 px per second and the arrival radius is 4 px,
    // and the module has no ARRIVE_DISTANCE_PX export.
    expect(WALK_SPEED_PX_PER_S).toBe(60);
    expect(ARRIVAL_PX).toBe(4);
    expect('ARRIVE_DISTANCE_PX' in boyWalkModule).toBe(false);
  });
});

describe('numeric floor walk start clears the pending object walk (UNIT-975)', () => {
  it('Given a pending object walk, when a numeric walk to x 300 starts, then the pending walk is cleared and no object action runs on arrival', () => {
    // Given a fake scene whose walkTo keeps the arrival callback, and a pending object walk with its x set
    const fake = fakeWalkScene(0);
    vi.mocked(performObjectAction).mockClear();
    selectPendingWalk(fake.scene, 'fake-object', { x: 0, y: 0, width: 10, height: 10 });
    setPendingWalkX(fake.scene, 200);
    expect(getPendingWalk(fake.scene)).toBeDefined();

    // When a numeric floor walk to x 300 starts and the boy arrives
    const onArrive = vi.fn();
    startBoyWalk(fake.scene, 300, onArrive);
    expect(getPendingWalk(fake.scene)).toBeUndefined();
    fake.runUntilArrival();

    // Then the arrival callback runs once and performObjectAction is never called
    expect(fake.boy.x).toBe(300);
    expect(onArrive).toHaveBeenCalledTimes(1);
    expect(performObjectAction).not.toHaveBeenCalled();
  });
});

describe('createFakeWalk arrival spec (REQ-3)', () => {
  it('reports arrival once when the boy is 3 px from the target and stepped twice', () => {
    // Given a controller with target x 100 and a spy arrival callback, and the boy at x 97 (3 px away),
    // When the controller is stepped, and then stepped again,
    // Then the spy is called exactly once.
    const spy = vi.fn();
    const c = createFakeWalk(97, spy);
    c.setTarget(100);
    c.update(0);
    c.update(0);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('stays silent after arrival: no further calls when stepped three more times at x 100', () => {
    // Given a controller with the boy at x 100 and a spy arrival callback, and an object whose side stop is x 100,
    // When the arrival step runs and then three more steps run with the boy at x 100,
    // Then the spy is still called exactly once.
    const spy = vi.fn();
    const c = createFakeWalk(100, spy);
    c.setTarget(106); // side stop = 106 - 6 = 100
    c.update(0);
    expect(spy).toHaveBeenCalledTimes(1);
    c.update(0);
    c.update(0);
    c.update(0);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('replaced target reports only for the new target: one step at x 198 toward target 200', () => {
    // Given a controller with target x 100, then the target replaced by x 200 before any arrival,
    // and the boy moved to x 198 (2 px from the new target),
    // When one step runs at x 198,
    // Then the spy is called exactly once, for the replacement target only.
    const spy = vi.fn();
    const c = createFakeWalk(198, spy);
    c.setTarget(100);
    c.setTarget(200);
    c.update(0);
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe('createFakeWalk arrival reporting', () => {
  it('arrival reported once: onArrive fires exactly once when the boy reaches the target within 4 px', () => {
    // Given a controller starting at x 0 with an onArrive spy,
    // When the target is set to 10 and update(1000) runs repeatedly past arrival,
    // Then onArrive has been called exactly once.
    const spy = vi.fn();
    const c = createFakeWalk(0, spy);
    c.setTarget(10);
    for (let i = 0; i < 5; i++) c.update(1000);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('replaced target never reports: the abandoned target 100 never triggers onArrive', () => {
    // Given a controller at x 0 with an onArrive spy and an object at 100 (side stop 94) that is replaced by an object at -6,
    // When update runs after the target changes to -6 and then settles,
    // Then onArrive is called exactly once, and the boy stands at x 0 (not 94).
    const spy = vi.fn();
    const c = createFakeWalk(0, spy);
    c.setTarget(100);
    c.update(100);
    c.setTarget(-6); // side stop = -6 + 6 = 0
    let x = 0;
    for (let i = 0; i < 3; i++) x = c.update(1000);
    expect(x).toBe(0);
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe('startBoyWalk cancel', () => {
  it('a walk cancelled by clearPendingWalk does not call onArrive when the boy later arrives', () => {
    // Given a fake scene whose walkTo keeps its arrival callback, and startBoyWalk to x 100,
    // When clearPendingWalk cancels the walk before the boy arrives,
    // Then the late arrival does not call onArrive.
    const fake = fakeWalkScene(0);
    const onArrive = vi.fn();
    startBoyWalk(fake.scene, fakeTarget(100), onArrive);
    expect(fake.boy.walkTo).toHaveBeenCalledTimes(1);
    clearPendingWalk(fake.scene);
    fake.walk.onArrive?.();
    expect(onArrive).not.toHaveBeenCalled();
  });
});

describe('stepWalk moves at WALK_SPEED_PX_PER_S and never overshoots', () => {
  it('stepWalk moves the boy 60 px in one second toward a target 100 px away', () => {
    // Given the boy at x 0 and a walk target at x 100, When one 1000 ms step runs,
    // Then the boy moves at WALK_SPEED_PX_PER_S = 60 px per second to x 60.
    expect(stepWalk(0, 100, 1000)).toBe(60);
  });

  it('stepWalk does not overshoot a target closer than one step', () => {
    // Given the boy at x 0 and a walk target at x 10, When one 1000 ms step runs,
    // Then the boy stops exactly at the target x 10 and does not pass it.
    expect(stepWalk(0, 10, 1000)).toBe(10);
  });

  it('stepWalk moves 30 px in 500 ms leftward toward a target at x 0', () => {
    // Given the boy at x 100 and a walk target at x 0, When one 500 ms step runs,
    // Then the boy moves 30 px toward the target to x 70.
    expect(stepWalk(100, 0, 500)).toBe(70);
  });
});

// A fake scene whose boy also has a y, so the tests can check that a floor walk never changes it.
function fakeWalkSceneWithY(startX: number) {
  const fake = fakeWalkScene(startX);
  const boy = fake.boy as typeof fake.boy & { y: number };
  boy.y = 300;
  return fake;
}

describe('new: floor walk direction, speed and arrival', () => {
  it('walks right from x 0 to x 200: every step moves right by at most WALK_SPEED_PX_PER_S * 0.1, boy.y is unchanged, and the walk ends exactly at 200', () => {
    // Given the boy at x 0 with y 300 and a walk to x 200,
    // When advanceBoyWalk runs with dt 0.1 s until arrival,
    // Then every step increases x by at most 6 px, y stays 300, and x ends at exactly 200.
    const fake = fakeWalkSceneWithY(0);
    const onArrive = vi.fn();
    startBoyWalk(fake.scene, 200, onArrive);
    const deltas: number[] = [];
    let prev = fake.boy.x;
    for (let i = 0; i < 200 && onArrive.mock.calls.length === 0; i++) {
      advanceBoyWalk(fake.scene, 0.1);
      deltas.push(fake.boy.x - prev);
      prev = fake.boy.x;
    }
    expect(onArrive).toHaveBeenCalledTimes(1);
    expect(deltas.length).toBeGreaterThan(1);
    for (const d of deltas) {
      expect(d).toBeGreaterThan(0);
      expect(d).toBeLessThanOrEqual(WALK_SPEED_PX_PER_S * 0.1);
    }
    expect(fake.boy.x).toBe(200);
    expect((fake.boy as typeof fake.boy & { y: number }).y).toBe(300);
  });

  it('walks left from x 200 to x 0: every step moves left by at most WALK_SPEED_PX_PER_S * 0.1, boy.y is unchanged, and the walk ends exactly at 0', () => {
    // Given the boy at x 200 with y 300 and a walk to x 0,
    // When advanceBoyWalk runs with dt 0.1 s until arrival,
    // Then every step decreases x by at most 6 px, y stays 300, and x ends at exactly 0.
    const fake = fakeWalkSceneWithY(200);
    const onArrive = vi.fn();
    startBoyWalk(fake.scene, 0, onArrive);
    const deltas: number[] = [];
    let prev = fake.boy.x;
    for (let i = 0; i < 200 && onArrive.mock.calls.length === 0; i++) {
      advanceBoyWalk(fake.scene, 0.1);
      deltas.push(fake.boy.x - prev);
      prev = fake.boy.x;
    }
    expect(onArrive).toHaveBeenCalledTimes(1);
    expect(deltas.length).toBeGreaterThan(1);
    for (const d of deltas) {
      expect(d).toBeLessThan(0);
      expect(Math.abs(d)).toBeLessThanOrEqual(WALK_SPEED_PX_PER_S * 0.1);
    }
    expect(fake.boy.x).toBe(0);
    expect((fake.boy as typeof fake.boy & { y: number }).y).toBe(300);
  });

  it('walks right from mid-room x 240 to x 400 and left from x 240 to x 100, each ending exactly on its target', () => {
    // Given the boy at x 240, When a walk to x 400 runs to arrival, Then x ends at 400 and facing is right;
    // Given the boy at x 240, When a walk to x 100 runs to arrival, Then x ends at 100 and facing is left.
    const right = fakeWalkSceneWithY(240);
    startBoyWalk(right.scene, 400, vi.fn());
    for (let i = 0; i < 200 && right.boy.x !== 400; i++) advanceBoyWalk(right.scene, 0.1);
    expect(right.boy.x).toBe(400);
    expect(right.boy.facing).toBe('right');

    const left = fakeWalkSceneWithY(240);
    startBoyWalk(left.scene, 100, vi.fn());
    for (let i = 0; i < 200 && left.boy.x !== 100; i++) advanceBoyWalk(left.scene, 0.1);
    expect(left.boy.x).toBe(100);
    expect(left.boy.facing).toBe('left');
  });

  it('50 px and 500 px walks from x 0 advance WALK_SPEED_PX_PER_S * 0.1 per step, with the same first-step delta', () => {
    // Given the boy at x 0, When a walk to x 50 and a separate walk to the floor edge (x 480: a 500 px request is clamped to FLOOR_MAX_X) each take 0.1 s steps,
    // Then both first steps move exactly 6 px, and every step before arrival moves exactly 6 px.
    const short = fakeWalkScene(0);
    startBoyWalk(short.scene, 50, vi.fn());
    const shortDeltas: number[] = [];
    let prev = short.boy.x;
    for (let i = 0; i < 200 && short.boy.x !== 50; i++) {
      advanceBoyWalk(short.scene, 0.1);
      shortDeltas.push(short.boy.x - prev);
      prev = short.boy.x;
    }

    const long = fakeWalkScene(0);
    startBoyWalk(long.scene, 500, vi.fn());
    const longDeltas: number[] = [];
    prev = long.boy.x;
    for (let i = 0; i < 200 && long.boy.x !== FLOOR_MAX_X; i++) {
      advanceBoyWalk(long.scene, 0.1);
      longDeltas.push(long.boy.x - prev);
      prev = long.boy.x;
    }

    expect(shortDeltas[0]).toBe(WALK_SPEED_PX_PER_S * 0.1);
    expect(longDeltas[0]).toBe(WALK_SPEED_PX_PER_S * 0.1);
    expect(shortDeltas.slice(0, -1).every((d) => d === WALK_SPEED_PX_PER_S * 0.1)).toBe(true);
    expect(longDeltas.slice(0, -1).every((d) => d === WALK_SPEED_PX_PER_S * 0.1)).toBe(true);
    expect(short.boy.x).toBe(50);
    expect(long.boy.x).toBe(FLOOR_MAX_X);
  });

  it('arrival writes sessionStore.boy as {x: 200, facing: right} for a walk to the right', () => {
    // Given the boy at x 0 facing right, When a walk to x 200 runs to arrival,
    // Then sessionStore.boy equals {x: 200, facing: 'right'}.
    const fake = fakeWalkScene(0);
    startBoyWalk(fake.scene, 200, vi.fn());
    for (let i = 0; i < 200 && fake.boy.x !== 200; i++) advanceBoyWalk(fake.scene, 0.1);
    expect(useSessionStore.getState().boy).toEqual({ x: 200, facing: 'right' });
  });
});

describe('new: retarget mid-walk and same-spot click', () => {
  it('a retarget mid-walk moves the next step from the current x by at most WALK_SPEED_PX_PER_S * dt, ends at 100, and the replaced arrival never runs', () => {
    // Given a walk from x 0 to x 400 stepped twice (x 12), When the target is replaced by x 100,
    // Then the next step moves from x 12 by at most 6 px, the walk ends at x 100,
    // and the first walk's onArrive never runs.
    const fake = fakeWalkScene(0);
    const firstArrive = vi.fn();
    startBoyWalk(fake.scene, 400, firstArrive);
    advanceBoyWalk(fake.scene, 0.1);
    advanceBoyWalk(fake.scene, 0.1);
    expect(fake.boy.x).toBe(12);

    const secondArrive = vi.fn();
    startBoyWalk(fake.scene, 100, secondArrive);
    advanceBoyWalk(fake.scene, 0.1);
    const step = fake.boy.x - 12;
    expect(step).toBeGreaterThan(0);
    expect(Math.abs(step)).toBeLessThanOrEqual(WALK_SPEED_PX_PER_S * 0.1);

    for (let i = 0; i < 200 && fake.boy.x !== 100; i++) advanceBoyWalk(fake.scene, 0.1);
    expect(fake.boy.x).toBe(100);
    expect(secondArrive).toHaveBeenCalledTimes(1);
    expect(firstArrive).not.toHaveBeenCalled();
  });

  it('a same-spot click with target within ARRIVAL_PX of boy.x leaves the play mock uncalled and boy.x unchanged', () => {
    // Given the boy at x 100 with a play spy, When startBoyWalk targets x 102 (2 px away, within ARRIVAL_PX 4),
    // Then play is never called, walkTo is never called, boy.x stays 100 and onArrive never runs.
    const fake = fakeWalkSceneWithY(100);
    const play = vi.fn();
    const scene = { ...fake.scene, characters: { play } } as unknown as BoyWalkScene;
    const onArrive = vi.fn();
    startBoyWalk(scene, 102, onArrive);
    expect(play).not.toHaveBeenCalled();
    expect(fake.boy.walkTo).not.toHaveBeenCalled();
    expect(fake.boy.x).toBe(100);
    expect(onArrive).not.toHaveBeenCalled();
  });
});

describe('startBoyWalk arrival dispatch and interact-then-idle sequencing', () => {
  it('startBoyWalk walks the boy to the target x and calls onArrive exactly once on arrival', () => {
    // Given a fake scene with the boy at x 0 and an onArrive spy, When startBoyWalk walks to an object at x 100
    // and the fake clock reaches it, Then the boy stands at the side stop x 94 (100 - 6) and onArrive has been called exactly once.
    const fake = fakeWalkScene(0);
    const onArrive = vi.fn();
    startBoyWalk(fake.scene, fakeTarget(100), onArrive);
    expect(fake.boy.walkTo).toHaveBeenCalledWith(94, expect.any(Function));
    fake.runUntilArrival();
    expect(fake.boy.x).toBe(94);
    expect(onArrive).toHaveBeenCalledTimes(1);
  });

  it('startBoyWalk does not call onArrive a second time when the walk reports arrival again', () => {
    // Given a startBoyWalk to x 100 whose walk callback fires twice,
    // When both arrivals are reported, Then onArrive is still called exactly once.
    const fake = fakeWalkScene(0);
    const onArrive = vi.fn();
    startBoyWalk(fake.scene, fakeTarget(100), onArrive);
    fake.runUntilArrival();
    fake.walk.onArrive?.();
    expect(onArrive).toHaveBeenCalledTimes(1);
  });

  it('startBoyWalk runs onArrive before the interact play call', () => {
    // Given a fake characters double and startBoyWalk to x 100 whose onArrive plays the arrival interact,
    // When the boy arrives, Then onArrive runs before interactThenIdle starts interact, and each runs once.
    const fake = fakeWalkScene(0);
    const characters = { interactThenIdle: vi.fn() };
    const onArrive = vi.fn(() => playArrivalInteract(characters as unknown as Parameters<typeof playArrivalInteract>[0]));
    startBoyWalk(fake.scene, fakeTarget(100), onArrive);
    fake.runUntilArrival();
    expect(onArrive).toHaveBeenCalledTimes(1);
    expect(characters.interactThenIdle).toHaveBeenCalledTimes(1);
    expect(onArrive.mock.invocationCallOrder[0]).toBeLessThan(
      characters.interactThenIdle.mock.invocationCallOrder[0],
    );
  });

  it('startBoyWalk starts no interact or action before the boy arrives', () => {
    // Given a fake scene with the boy walking to x 100 that has not yet arrived,
    // When startBoyWalk has only started the walk, Then onArrive has not been called and no interact plays.
    const fake = fakeWalkScene(0);
    const characters = { interactThenIdle: vi.fn() };
    const onArrive = vi.fn(() => playArrivalInteract(characters as unknown as Parameters<typeof playArrivalInteract>[0]));
    startBoyWalk(fake.scene, fakeTarget(100), onArrive);
    expect(onArrive).not.toHaveBeenCalled();
    expect(characters.interactThenIdle).not.toHaveBeenCalled();
  });

  it('startBoyWalk writes pending target and clears it on arrival', () => {
    // Given a fake scene and startBoyWalk to x 100, When the walk is started,
    // Then the walk is pending: it asked for the side stop 94 (object at 100) and onArrive has not run. When the boy arrives,
    // Then onArrive has run once, a repeated arrival does nothing, and the scene holds no walk state of its own.
    const fake = fakeWalkScene(0);
    const onArrive = vi.fn();
    startBoyWalk(fake.scene, fakeTarget(100), onArrive);
    expect(fake.walk.toX).toBe(94);
    expect(onArrive).not.toHaveBeenCalled();
    fake.runUntilArrival();
    expect(onArrive).toHaveBeenCalledTimes(1);
    fake.walk.onArrive?.();
    expect(onArrive).toHaveBeenCalledTimes(1);
    expect(Object.keys(fake.scene).sort()).toEqual(['boy', 'session', 'stepper']);
  });
});

describe('playArrivalInteract idle gate', () => {
  it('idle does not start while interact plays and starts once interact completes', () => {
    // Given a characters double that records play calls and holds the interact complete callback,
    // When playArrivalInteract runs, Then interact plays and idle is not played until the complete callback runs,
    // and idle is played exactly once after it.
    let onInteractComplete: (() => void) | undefined;
    const play = vi.fn((_target: string, name: string, cb?: () => void) => {
      if (name === 'interact') onInteractComplete = cb;
    });
    const characters = { play } as unknown as Parameters<typeof playArrivalInteract>[0];
    playArrivalInteract(characters);
    expect(play).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenNthCalledWith(1, 'boy', 'interact', expect.any(Function));
    expect(play.mock.calls.some(([, name]) => name === 'idle')).toBe(false);
    onInteractComplete?.();
    expect(play).toHaveBeenCalledTimes(2);
    expect(play).toHaveBeenNthCalledWith(2, 'boy', 'idle');
  });
});

// Records clip requests and x writes in one log, so a test can see which came first.
interface WalkEvent { kind: 'clip' | 'move'; value: string | number }
function fakeClipScene(startX: number, facing: WalkFacing = 'right') {
  let x = startX;
  let currentFacing: WalkFacing = facing;
  const events: WalkEvent[] = [];
  const walks: Array<{ toX: number; onArrive: () => void }> = [];
  const boy = {
    get x(): number {
      return x;
    },
    set x(value: number) {
      events.push({ kind: 'move', value });
      x = value;
    },
    get facing(): WalkFacing {
      return currentFacing;
    },
    set facing(value: WalkFacing) {
      currentFacing = value;
    },
    walkTo(toX: number, onArrive: () => void) {
      walks.push({ toX, onArrive });
    },
  };
  const characters = {
    play: vi.fn((_target: string, name: string) => {
      events.push({ kind: 'clip', value: name });
    }),
  };
  const stepper = createSpyStepper();
  const scene = { boy, session: { seq: 0 }, characters, stepper } as unknown as BoyWalkScene;
  return { scene, events, walks, read: () => x };
}

describe('startBoyWalk plays walk-left and walk-right before the first step', () => {
  it('plays walk-left before the first x change when the target is left of the boy', () => {
    // Given the boy at x 50 and a target at x 10, to his left,
    // When the walk starts and the boy is stepped,
    // Then walk-left is recorded before the first x change.
    const fake = fakeClipScene(50);
    startBoyWalk(fake.scene, fakeTarget(10), () => undefined);
    fake.scene.boy.x = stepWalk(fake.read(), fake.walks[0].toX, 100);

    const firstClip = fake.events.findIndex((e) => e.kind === 'clip');
    const firstMove = fake.events.findIndex((e) => e.kind === 'move');
    expect(fake.events[firstClip]).toEqual({ kind: 'clip', value: 'walk-left' });
    expect(firstClip).toBeLessThan(firstMove);
  });

  it('plays walk-right before the first x change when the target is right of the boy', () => {
    // Given the boy at x 0 and a target at x 80, to his right,
    // When the walk starts and the boy is stepped,
    // Then walk-right is recorded before the first x change.
    const fake = fakeClipScene(0);
    startBoyWalk(fake.scene, fakeTarget(80), () => undefined);
    fake.scene.boy.x = stepWalk(fake.read(), fake.walks[0].toX, 100);

    const firstClip = fake.events.findIndex((e) => e.kind === 'clip');
    const firstMove = fake.events.findIndex((e) => e.kind === 'move');
    expect(fake.events[firstClip]).toEqual({ kind: 'clip', value: 'walk-right' });
    expect(firstClip).toBeLessThan(firstMove);
  });
});

describe('startBoyWalk: a second startBoyWalk drops the earlier onArrive', () => {
  it('calls only the second onArrive once when a second walk replaces the first before arrival', () => {
    // Given the boy at x 0, a walk to target A at x 100 with onA, and then a walk to target B at x 40 with onB,
    // When the clock runs until the boy reaches the pending target and the stale walk's callback fires,
    // Then onB is called once and onA is never called.
    const fake = fakeClipScene(0);
    const onA = vi.fn();
    const onB = vi.fn();
    startBoyWalk(fake.scene, fakeTarget(100), onA);
    startBoyWalk(fake.scene, fakeTarget(40), onB);

    // Step the boy to the most recent target, then fire its arrival callback.
    const latest = fake.walks[fake.walks.length - 1];
    for (let i = 0; i < 100 && fake.read() !== latest.toX; i++) {
      fake.scene.boy.x = stepWalk(fake.read(), latest.toX, 1000);
    }
    latest.onArrive();
    fake.walks[0].onArrive();

    expect(onB).toHaveBeenCalledTimes(1);
    expect(onA).not.toHaveBeenCalled();
  });
});

describe('BootScene.walkTo starts the walk through startBoyWalk', () => {
  it('walk_calls_start_boy_walk: walkTo passes the scene, the target object and an onArrive callback to startBoyWalk once', () => {
    // Given a BootScene (Phaser faked) and an object whose walk target x is 100,
    // When walkTo is called with that object,
    // Then startBoyWalk is called once with (scene, object, onArrive function).
    const scene = new BootScene();
    const target = { spec: { id: 'bed', position: { x: 100, y: 0 } } } as unknown as Parameters<typeof startBoyWalk>[1];
    vi.mocked(startBoyWalk).mockClear();

    scene.walkTo(target);

    expect(startBoyWalk).toHaveBeenCalledTimes(1);
    expect(startBoyWalk).toHaveBeenCalledWith(scene, target, expect.any(Function));
  });
});

describe('boyWalk step sounds', () => {
  beforeEach(() => {
    vi.mocked(play).mockClear();
    installFakeAudio();
    useUiStore.setState({ soundEnabled: true });
  });

  afterEach(() => {
    removeFakeAudio();
  });

  // The step ids requested through play so far, in call order.
  const playedIds = () => vi.mocked(play).mock.calls.map(([id]) => id);

  it('step ids alternate a b a', () => {
    // Given a walk from x 0 to a far x 1000 with sound on,
    // When 100 ms steps run until three step sounds are requested,
    // Then the requested ids are step-a, step-b, step-a in that order.
    const c = createFakeWalk(0, vi.fn());
    c.setTarget(1000);
    for (let i = 0; i < 1000 && playedIds().length < 3; i++) c.update(100);
    expect(playedIds()).toEqual(['step-a', 'step-b', 'step-a']);
  });

  it('no step after arrival or cancel', () => {
    // Given a walk to x 100 with sound on, When the boy arrives within ARRIVAL_PX,
    // Then three more advances request no step sound.
    // Given a second walk cancelled mid-walk, When three more advances run, Then no step is requested,
    // and a following walk's first id differs from the last id played before the cancel.
    const arrived = createFakeWalk(0, vi.fn());
    arrived.setTarget(100);
    arrived.update(1000);
    arrived.update(1000);
    const atArrival = playedIds().length;
    arrived.update(1000);
    arrived.update(1000);
    arrived.update(1000);
    expect(playedIds().length).toBe(atArrival);

    const cancelled = createFakeWalk(0, vi.fn());
    cancelled.setTarget(1000);
    cancelled.update(1000);
    const atCancel = playedIds().length;
    expect(atCancel).toBeGreaterThan(0);
    const lastBeforeCancel = playedIds()[atCancel - 1];
    cancelled.cancel();
    cancelled.update(1000);
    cancelled.update(1000);
    cancelled.update(1000);
    expect(playedIds().length).toBe(atCancel);

    cancelled.setTarget(1000);
    cancelled.update(1000);
    expect(playedIds().length).toBeGreaterThan(atCancel);
    expect(playedIds()[atCancel]).not.toBe(lastBeforeCancel);
  });

  it('muted walk plays no step and moves the same', () => {
    // Given the same walk to x 1000 run with sound on and with sound off, using 100 ms steps,
    // When the sound-on walk has requested three step sounds,
    // Then the muted walk over the same number of steps starts no audio source and ends at the same x.
    useUiStore.setState({ soundEnabled: true });
    const loud = createFakeWalk(0, vi.fn());
    loud.setTarget(1000);
    let loudX = 0;
    let updates = 0;
    while (playedIds().length < 3 && updates < 1000) {
      loudX = loud.update(100);
      updates++;
    }
    expect(playedIds()).toEqual(['step-a', 'step-b', 'step-a']);
    expect(audioStarts).toHaveLength(3);

    vi.mocked(play).mockClear();
    audioStarts.length = 0;
    useUiStore.setState({ soundEnabled: false });
    const quiet = createFakeWalk(0, vi.fn());
    quiet.setTarget(1000);
    let quietX = 0;
    for (let i = 0; i < updates; i++) quietX = quiet.update(100);
    expect(audioStarts).toHaveLength(0);
    expect(quietX).toBe(loudX);
  });

  it('muted walk requests no step sound and moves the same', () => {
    // Given the same three-step walk to x 1000 run twice, once with soundEnabled true and once false,
    // When advanceBoyWalk runs three times (1000 ms each) and boy.x is collected after each advance,
    // Then the muted run starts no audio source and its boy.x sequence equals the sound-on sequence.
    const walkXs = (soundEnabled: boolean) => {
      useUiStore.setState({ soundEnabled });
      const fake = fakeWalkScene(0);
      startBoyWalk(fake.scene, fakeTarget(1000), vi.fn());
      const xs: number[] = [];
      for (let i = 0; i < 3; i++) {
        advanceBoyWalk(fake.scene, 1);
        xs.push(fake.boy.x);
      }
      return xs;
    };

    const loudXs = walkXs(true);
    expect(playedIds().length).toBeGreaterThan(0);
    expect(audioStarts.length).toBeGreaterThan(0);

    vi.mocked(play).mockClear();
    audioStarts.length = 0;
    const mutedXs = walkXs(false);
    expect(audioStarts).toHaveLength(0);
    expect(mutedXs).toEqual(loudXs);
  });
});

describe('boyWalk step sounds through the real startBoyWalk, advanceBoyWalk and cancelBoyWalk', () => {
  beforeEach(() => {
    vi.mocked(play).mockClear();
    useUiStore.setState({ soundEnabled: true });
  });

  // The step ids requested through the sfx play function so far, in call order.
  const playedIds = () => vi.mocked(play).mock.calls.map(([id]) => id);

  // A fake boy scene with a real walk session; the walk is driven by the real advanceBoyWalk.
  function walkScene(startX: number) {
    const fake = fakeWalkScene(startX);
    const scene: BoyWalkScene = { ...fake.scene, session: createBoyWalkSession() };
    return { ...fake, scene };
  }

  it('step sounds alternate step-a, step-b, step-a over three steps', () => {
    // Given a walk from x 0 to x 1000 with sound on, When advanceBoyWalk runs in 0.1 s steps until three step sounds are requested,
    // Then the requested ids are step-a, step-b, step-a in that order.
    const { scene } = walkScene(0);
    startBoyWalk(scene, 1000, vi.fn());
    for (let i = 0; i < 1000 && playedIds().length < 3; i++) advanceBoyWalk(scene, 0.1);
    expect(playedIds()).toEqual(['step-a', 'step-b', 'step-a']);
  });

  it('no step sound after arrival: three more advances once within ARRIVAL_PX request nothing', () => {
    // Given a walk from x 0 to x 100 with sound on, When advanceBoyWalk runs until the boy is within ARRIVAL_PX of x 100,
    // Then the step count is unchanged by three more advanceBoyWalk calls.
    const { scene, boy } = walkScene(0);
    startBoyWalk(scene, 100, vi.fn());
    for (let i = 0; i < 1000 && Math.abs(100 - boy.x) > ARRIVAL_PX; i++) advanceBoyWalk(scene, 0.1);
    expect(Math.abs(100 - boy.x)).toBeLessThanOrEqual(ARRIVAL_PX);
    const atArrival = playedIds().length;
    expect(atArrival).toBeGreaterThan(0);
    advanceBoyWalk(scene, 0.1);
    advanceBoyWalk(scene, 0.1);
    advanceBoyWalk(scene, 0.1);
    expect(playedIds().length).toBe(atArrival);
  });

  it('cancel stops steps and the next walk starts with step-a: no step after cancelBoyWalk, and the next walk starts with step-a', () => {
    // Given a walk to x 1000 with one step played, When cancelBoyWalk runs and advanceBoyWalk runs twice,
    // Then the step count is unchanged; and a new walk's first step id is step-a, because cancel resets the stepper.
    const { scene } = walkScene(0);
    startBoyWalk(scene, 1000, vi.fn());
    advanceBoyWalk(scene, 0.5);
    const atCancel = playedIds().length;
    expect(atCancel).toBe(1);
    cancelBoyWalk(scene.session);
    advanceBoyWalk(scene, 0.5);
    advanceBoyWalk(scene, 0.5);
    expect(playedIds().length).toBe(atCancel);

    startBoyWalk(scene, 1000, vi.fn());
    advanceBoyWalk(scene, 0.5);
    expect(playedIds().length).toBe(atCancel + 1);
    expect(playedIds()[atCancel]).toBe('step-a');
  });
});

describe('advanceBoyWalk advances stepper while walking', () => {
  it('advanceBoyWalk advances stepper while walking', () => {
    // Given a walk from x 0 to a far x 1000, When advanceBoyWalk runs twice with dt 0.1 s,
    // Then stepper tick is called exactly twice, each time with 0.1.
    const c = createFakeWalk(0, vi.fn());
    c.setTarget(1000);
    c.update(100);
    c.update(100);
    expect(c.stepper.tick).toHaveBeenCalledTimes(2);
    expect(c.stepper.tick).toHaveBeenNthCalledWith(1, 0.1);
    expect(c.stepper.tick).toHaveBeenNthCalledWith(2, 0.1);
  });

  it('advanceBoyWalk with no walk pending does not advance stepper', () => {
    // Given no walk pending, When advanceBoyWalk runs, Then stepper tick is not called.
    const c = createFakeWalk(0, vi.fn());
    c.update(100);
    expect(c.stepper.tick).not.toHaveBeenCalled();
  });
});

describe('advanceBoyWalk drives and stops the stepper', () => {
  it('ticks the stepper with 0.1 twice and moves the boy WALK_SPEED_PX_PER_S * 0.1 per call', () => {
    // Given a walk from x 0 to x 1000 started with startBoyWalk on a fake scene with a spy stepper,
    // When advanceBoyWalk(scene, 0.1) runs twice,
    // Then the stepper tick calls are [0.1, 0.1] and boy.x has increased by WALK_SPEED_PX_PER_S * 0.1 (6 px) each time.
    const fake = fakeWalkScene(0);
    startBoyWalk(fake.scene, fakeTarget(1000), vi.fn());
    advanceBoyWalk(fake.scene, 0.1);
    expect(fake.boy.x).toBeCloseTo(WALK_SPEED_PX_PER_S * 0.1);
    advanceBoyWalk(fake.scene, 0.1);
    expect(fake.boy.x).toBeCloseTo(WALK_SPEED_PX_PER_S * 0.1 * 2);
    expect(fake.stepper.tick.mock.calls).toEqual([[0.1], [0.1]]);
  });

  it('stops the stepper once on arrival and never ticks after it', () => {
    // Given a walk from x 0 to an object at x 10 (side stop 4) on a fake scene with a spy stepper,
    // When advanceBoyWalk(scene, 0.1) runs until the boy arrives and then three more times,
    // Then stepper stop is called exactly once and the tick count does not grow after arrival.
    const fake = fakeWalkScene(0);
    const onArrive = vi.fn();
    startBoyWalk(fake.scene, fakeTarget(10), onArrive);
    for (let i = 0; i < 100 && fake.boy.x !== 4; i++) advanceBoyWalk(fake.scene, 0.1);
    expect(fake.boy.x).toBe(4);
    expect(onArrive).toHaveBeenCalledTimes(1);
    expect(fake.stepper.stop).toHaveBeenCalledTimes(1);
    const ticksAtArrival = fake.stepper.tick.mock.calls.length;
    advanceBoyWalk(fake.scene, 0.1);
    advanceBoyWalk(fake.scene, 0.1);
    advanceBoyWalk(fake.scene, 0.1);
    expect(fake.stepper.tick).toHaveBeenCalledTimes(ticksAtArrival);
    expect(fake.stepper.stop).toHaveBeenCalledTimes(1);
  });

  it('cancelBoyWalk stops the stepper and no tick follows the cancel', () => {
    // Given a walk from x 0 to x 1000 with one advanceBoyWalk(scene, 0.1) tick,
    // When cancelBoyWalk(scene.session) runs and advanceBoyWalk(scene, 0.1) runs twice,
    // Then stepper stop is called and the tick count does not grow after the cancel.
    const fake = fakeWalkScene(0);
    startBoyWalk(fake.scene, fakeTarget(1000), vi.fn());
    advanceBoyWalk(fake.scene, 0.1);
    expect(fake.stepper.stop).not.toHaveBeenCalled();
    cancelBoyWalk(fake.scene.session);
    expect(fake.stepper.stop).toHaveBeenCalledTimes(1);
    const ticksAtCancel = fake.stepper.tick.mock.calls.length;
    advanceBoyWalk(fake.scene, 0.1);
    advanceBoyWalk(fake.scene, 0.1);
    expect(fake.stepper.tick).toHaveBeenCalledTimes(ticksAtCancel);
  });
});

describe('arrival and cancel reset stepper', () => {
  it('arrival resets stepper once and later advances play nothing', () => {
    // Given a walk from x 0 to x 100, When 1000 ms frames run until the boy is within ARRIVAL_PX,
    // Then stepper stop is called exactly once, and later advanceBoyWalk calls do not tick the stepper.
    const c = createFakeWalk(0, vi.fn());
    c.setTarget(100);
    c.update(1000);
    c.update(1000);
    expect(c.stepper.stop).toHaveBeenCalledTimes(1);
    const ticksAtArrival = c.stepper.tick.mock.calls.length;
    c.update(1000);
    c.update(1000);
    c.update(1000);
    expect(c.stepper.stop).toHaveBeenCalledTimes(1);
    expect(c.stepper.tick).toHaveBeenCalledTimes(ticksAtArrival);
  });

  it('cancel resets stepper and later advances play nothing', () => {
    // Given a walk from x 0 to x 1000 cancelled mid-walk, When cancelBoyWalk runs,
    // Then stepper stop is called once, and later advanceBoyWalk calls do not tick the stepper.
    const c = createFakeWalk(0, vi.fn());
    c.setTarget(1000);
    c.update(100);
    expect(c.stepper.stop).not.toHaveBeenCalled();
    c.cancel();
    expect(c.stepper.stop).toHaveBeenCalledTimes(1);
    const ticksAtCancel = c.stepper.tick.mock.calls.length;
    c.update(1000);
    c.update(1000);
    expect(c.stepper.stop).toHaveBeenCalledTimes(1);
    expect(c.stepper.tick).toHaveBeenCalledTimes(ticksAtCancel);
  });
});

describe('arrival runs the object action zero times', () => {
  it('arrival at an object runs no object action when arrival is reported twice', () => {
    // Given an object click whose walk to x 100 is started with startBoyWalk,
    // When the walk completes and the same arrival is reported again,
    // Then performObjectAction is never called and onArrive runs exactly once.
    vi.mocked(performObjectAction).mockClear();
    const fake = fakeWalkScene(0);
    const onArrive = vi.fn();
    startBoyWalk(fake.scene, fakeTarget(100), onArrive);
    fake.runUntilArrival();
    fake.walk.onArrive?.();
    expect(performObjectAction).toHaveBeenCalledTimes(0);
    expect(onArrive).toHaveBeenCalledTimes(1);
  });
});

describe('walk arrival at the desk runs no Inspect action', () => {
  it('arrival at the desk runs no performObjectAction and onArrive runs once', () => {
    // Given a click on the desk (Inspect) that records the pending walk and starts startBoyWalk to the desk's walk x 120,
    // When the walk arrives and the arrival is reported again,
    // Then performObjectAction is called 0 times and onArrive runs once.
    vi.mocked(performObjectAction).mockClear();
    const fake = fakeWalkScene(0);
    const bounds = { x: 100, y: 0, width: 40, height: 20 };
    selectPendingWalk(fake.scene, 'desk', bounds);
    const pending = getPendingWalk(fake.scene);
    expect(pending).toBeDefined();
    const desk = {
      spec: { id: 'desk', position: { x: 50, y: 0 }, interactionBounds: bounds, actions: [{ id: 'inspect' }] },
    } as unknown as Parameters<typeof startBoyWalk>[1];
    const onArrive = vi.fn();

    startBoyWalk(fake.scene, desk, onArrive);
    fake.runUntilArrival();
    fake.walk.onArrive?.();

    expect(performObjectAction).toHaveBeenCalledTimes(0);
    expect(onArrive).toHaveBeenCalledTimes(1);
  });
});

describe('arrival runs no first action (UNIT-917)', () => {
  it('arrival runs no first action and a repeat does not', () => {
    // Given a walk to an object started with the createFakeWalk helper,
    // When the boy arrives and arrival is advanced a second time,
    // Then performObjectAction is called 0 times and onArrive runs once.
    vi.mocked(performObjectAction).mockClear();
    const onArrive = vi.fn();
    const walk = createFakeWalk(0, onArrive);
    walk.setTarget(100);
    walk.update(2000);
    walk.update(2000);
    expect(performObjectAction).toHaveBeenCalledTimes(0);
    expect(onArrive).toHaveBeenCalledTimes(1);
  });

  it('a new walk clears the pending first action', () => {
    // Given a walk to a desk at x 100 that is superseded by a walk to x 200 before arrival,
    // When both walks arrive and the superseded walk's arrival is reported,
    // Then performObjectAction is never called for the superseded desk record, and only the new walk's onArrive runs.
    vi.mocked(performObjectAction).mockClear();
    const fake = fakeWalkScene(0);
    const onArriveFirst = vi.fn();
    const onArriveSecond = vi.fn();
    startBoyWalk(fake.scene, fakeTarget(100), onArriveFirst);
    const firstArrival = vi.mocked(fake.boy.walkTo).mock.calls[0][1];
    startBoyWalk(fake.scene, 200, onArriveSecond);
    fake.runUntilArrival();
    firstArrival();
    expect(performObjectAction).not.toHaveBeenCalled();
    expect(onArriveFirst).not.toHaveBeenCalled();
    expect(onArriveSecond).toHaveBeenCalledTimes(1);
  });
});

describe('arrival runs no action (UNIT-917)', () => {
  it('arrival runs no action: no object action, no story line, no sound, interact then idle, boy.x at the target', () => {
    // Given a bedroom object at x 120 (no interactionBounds, so its area is the point x 120) whose walk x is the sideStopX stop, and a boy at x 0 with a characters double that records clips,
    // When startBoyWalk walks to the object and advanceBoyWalk runs until the boy arrives,
    // Then performObjectAction is called 0 times, the story log length is unchanged, sfx play is called 0 times,
    // the clips played on arrival are interact then idle, and boy.x equals the walk target x (114).
    vi.mocked(performObjectAction).mockClear();
    vi.mocked(play).mockClear();
    const spec = { id: 'bedroom-object', position: { x: 120, y: 0 }, actions: [{ id: 'inspect' }] };
    const bedroomObject = { spec } as unknown as Parameters<typeof startBoyWalk>[1];
    // The side stop for a boy at x 0 is 120 - 6 = 114.
    const expectedX = clampFloorX(sideStopX(bedroomObject as unknown as Parameters<typeof sideStopX>[0], 0));

    const walks: Array<{ toX: number; onArrive: () => void }> = [];
    const clips: string[] = [];
    const boy = {
      x: 0,
      facing: 'right' as WalkFacing,
      walkTo: vi.fn((toX: number, onArrive: () => void) => {
        walks.push({ toX, onArrive });
      }),
    };
    // A clip finishes at once, so interact's completion starts idle as the real character layer does.
    const characters = {
      play: vi.fn((_target: string, name: string, done?: () => void) => {
        clips.push(name);
        done?.();
      }),
    };
    // A stepper that makes no sound, so any sfx play call would come from the arrival alone.
    const stepper = { advance: vi.fn(), reset: vi.fn(), tick: vi.fn(), stop: vi.fn() };
    const scene = { boy, session: { seq: 0 }, stepper, characters } as unknown as BoyWalkScene;
    // The arrival callback plays the interact-then-idle chain, as the scene's onBoyArrive does.
    const onArrive = vi.fn(() => playArrivalInteract(characters as unknown as Parameters<typeof playArrivalInteract>[0]));
    const storyBefore = useSessionStore.getState().storyLog.length;

    startBoyWalk(scene, bedroomObject, onArrive);
    const clipsBeforeArrival = clips.length;
    for (let i = 0; i < 100 && onArrive.mock.calls.length === 0; i++) {
      advanceBoyWalk(scene, 1);
    }

    expect(performObjectAction).toHaveBeenCalledTimes(0);
    expect(useSessionStore.getState().storyLog.length).toBe(storyBefore);
    expect(play).toHaveBeenCalledTimes(0);
    expect(clips.slice(clipsBeforeArrival)).toEqual(['interact', 'idle']);
    expect(boy.x).toBe(expectedX);
    expect(onArrive).toHaveBeenCalledTimes(1);
    expect(walks[0].toX).toBe(expectedX);
  });
});

describe('floor walk direction, clamp and facing (UNIT-987)', () => {
  const DT_S = 0.1;

  // A fake scene: the boy at x with y 50, and a character layer that records its clip plays.
  function sceneAt(x: number) {
    const boy = { x, y: 50, facing: 'right' as WalkFacing, walkTo: vi.fn() };
    const characters = { play: vi.fn() };
    const scene = {
      boy,
      session: createBoyWalkSession(),
      stepper: createSpyStepper(),
      characters,
    } as unknown as BoyWalkScene;
    return { scene, boy, characters };
  }

  // Advances the walk in DT_S steps until onArrive fires; returns the boy x before and after each step.
  function walkUntilArrival(scene: BoyWalkScene, boy: { x: number }, onArrive: ReturnType<typeof vi.fn>): number[] {
    const xs = [boy.x];
    for (let i = 0; i < 5000 && onArrive.mock.calls.length === 0; i++) {
      advanceBoyWalk(scene, DT_S);
      xs.push(boy.x);
    }
    return xs;
  }

  it('walks toward clamped target both ways', () => {
    // Given the boy at x 100 and y 50 facing right, When a floor walk to x 300 runs in 0.1 s steps,
    const right = sceneAt(100);
    const rightArrive = vi.fn();
    startBoyWalk(right.scene, 300, rightArrive);
    const rightXs = walkUntilArrival(right.scene, right.boy, rightArrive);

    // Then boy.x strictly increases on every step, ends exactly on 300, and boy.y stays 50
    for (let i = 1; i < rightXs.length; i++) expect(rightXs[i]).toBeGreaterThan(rightXs[i - 1]);
    expect(right.boy.x).toBe(300);
    expect(right.boy.y).toBe(50);
    // and the walk plays walk-right, arrival plays idle facing right, and sessionStore.boy holds that facing
    expect(right.characters.play.mock.calls[0]).toEqual(['boy', 'walk-right']);
    expect(right.characters.play).toHaveBeenLastCalledWith('boy', 'idle');
    expect(useSessionStore.getState().boy).toEqual({ x: 300, facing: 'right' });
    expect(rightArrive).toHaveBeenCalledTimes(1);

    // Given the boy at x 300 and y 50 facing right, When a floor walk to x 100 runs in 0.1 s steps,
    const left = sceneAt(300);
    const leftArrive = vi.fn();
    startBoyWalk(left.scene, 100, leftArrive);
    const leftXs = walkUntilArrival(left.scene, left.boy, leftArrive);

    // Then boy.x strictly decreases on every step, ends exactly on 100, and boy.y stays 50
    for (let i = 1; i < leftXs.length; i++) expect(leftXs[i]).toBeLessThan(leftXs[i - 1]);
    expect(left.boy.x).toBe(100);
    expect(left.boy.y).toBe(50);
    // and the walk plays walk-left, arrival plays idle facing left, and sessionStore.boy holds that facing
    expect(left.characters.play.mock.calls[0]).toEqual(['boy', 'walk-left']);
    expect(left.characters.play).toHaveBeenLastCalledWith('boy', 'idle');
    expect(left.boy.facing).toBe('left');
    expect(useSessionStore.getState().boy).toEqual({ x: 100, facing: 'left' });
    expect(leftArrive).toHaveBeenCalledTimes(1);

    // Given the boy at x 400 facing right, When a floor walk to x 9999 (beyond FLOOR_MAX_X) runs in 0.1 s steps,
    const clamped = sceneAt(400);
    const clampArrive = vi.fn();
    startBoyWalk(clamped.scene, 9999, clampArrive);
    const clampXs = walkUntilArrival(clamped.scene, clamped.boy, clampArrive);

    // Then boy.x strictly increases on every step and stops exactly on the target 9999
    for (let i = 1; i < clampXs.length; i++) expect(clampXs[i]).toBeGreaterThan(clampXs[i - 1]);
    expect(clamped.boy.x).toBe(9999);
    expect(clamped.boy.y).toBe(50);
    expect(clamped.characters.play.mock.calls[0]).toEqual(['boy', 'walk-right']);
    expect(clampArrive).toHaveBeenCalledTimes(1);
  });
});

describe('floor target', () => {
  it('floor_walk_300_increases_x_keeps_y: a floor target of 300 from x 100 raises x each step until 300 and never changes y', () => {
    // Given the boy at x 100 and y 50, When a floor target x 300 is started and advanced in fixed 0.1 s steps,
    // Then x increases on every step until it equals 300, stops there, and y stays 50.
    const fake = fakeWalkScene(100);
    const boy = fake.boy as typeof fake.boy & { y: number };
    boy.y = 50;
    startBoyWalk(fake.scene, 300, vi.fn());
    const xs: number[] = [boy.x];
    for (let i = 0; i < 1000 && boy.x !== 300; i++) {
      advanceBoyWalk(fake.scene, 0.1);
      xs.push(boy.x);
    }
    expect(boy.x).toBe(300);
    for (let i = 1; i < xs.length; i++) {
      expect(xs[i]).toBeGreaterThan(xs[i - 1]);
    }
    advanceBoyWalk(fake.scene, 0.1);
    expect(boy.x).toBe(300);
    expect(boy.y).toBe(50);
  });

  it('floor_walk_targets_are_not_clamped: targets -50 and 5000 walk the boy to exactly -50 and 5000', () => {
    // Given clampFloorX still bounds FLOOR_MIN_X and FLOOR_MAX_X for input, When a numeric target of -50 is started from x 100,
    // Then the walk aims at -50 and the boy ends there; and a target of 5000 walks the boy to exactly 5000.
    expect(clampFloorX(-50)).toBe(FLOOR_MIN_X);
    expect(clampFloorX(5000)).toBe(FLOOR_MAX_X);

    const low = fakeWalkScene(100);
    startBoyWalk(low.scene, -50, vi.fn());
    expect(low.walk.toX).toBe(-50);
    for (let i = 0; i < 1000 && low.boy.x !== -50; i++) advanceBoyWalk(low.scene, 0.1);
    expect(low.boy.x).toBe(-50);

    const high = fakeWalkScene(100);
    startBoyWalk(high.scene, 5000, vi.fn());
    expect(high.walk.toX).toBe(5000);
    for (let i = 0; i < 1000 && high.boy.x !== 5000; i++) advanceBoyWalk(high.scene, 0.1);
    expect(high.boy.x).toBe(5000);
  });

  it('floor_walk_same_spot_noop: a target within ARRIVAL_PX of the boy changes no session, pending walk, facing, animation or walk', () => {
    // Given the boy at x 100 facing left, When a floor target x 103 (ARRIVAL_PX - 1 away) is started,
    // Then no walk starts and session seq, pending walk, facing and the stepper and walkTo calls are unchanged.
    const fake = fakeWalkScene(100);
    fake.boy.facing = 'left';
    const boy = fake.boy as typeof fake.boy & { y: number };
    boy.y = 50;
    const pendingBefore = getPendingWalk(fake.scene);
    const seqBefore = fake.scene.session.seq;

    startBoyWalk(fake.scene, 100 + ARRIVAL_PX - 1, vi.fn());

    expect(fake.boy.walkTo).not.toHaveBeenCalled();
    expect(fake.scene.session.seq).toBe(seqBefore);
    expect(getPendingWalk(fake.scene)).toBe(pendingBefore);
    expect(fake.boy.facing).toBe('left');
    expect(fake.boy.x).toBe(100);
    expect(boy.y).toBe(50);
    expect(fake.stepper.tick).not.toHaveBeenCalled();
    expect(fake.stepper.advance).not.toHaveBeenCalled();
    expect(fake.stepper.reset).not.toHaveBeenCalled();
  });
});

// A scene whose characters.play is a spy, so the test can read the clips requested for the boy.
function recordingWalkScene(startX: number) {
  const boy = { x: startX, facing: 'right' as WalkFacing, walkTo: vi.fn() };
  const play = vi.fn();
  const scene: BoyWalkScene = {
    boy,
    session: { seq: 0 },
    stepper: createSpyStepper(),
    characters: { play } as unknown as BoyWalkScene['characters'],
  };
  return { scene, boy, play };
}

describe('direction and speed', () => {
  it('step_is_speed_times_dt: one 0.1 s step moves the boy WALK_SPEED_PX_PER_S * 0.1 toward targets 50 px and 400 px away', () => {
    // Given the boy at x 0 and walk targets 50 px and 400 px to the right,
    // When one advanceBoyWalk step of 0.1 s runs for each target,
    // Then the boy moves exactly WALK_SPEED_PX_PER_S * 0.1 px in each case.
    for (const distance of [50, 400]) {
      const { scene, boy } = recordingWalkScene(0);
      startBoyWalk(scene, distance, vi.fn());
      advanceBoyWalk(scene, 0.1);
      expect(boy.x).toBeCloseTo(WALK_SPEED_PX_PER_S * 0.1);
    }
  });

  it('left_target_walk_left_faces_left: a target left of the boy decreases x, plays walk-left and faces left', () => {
    // Given the boy at x 400 facing right and a walk target at x 350,
    // When the walk starts and one 0.1 s step runs,
    // Then x decreases, walk-left is played and the boy faces left.
    const { scene, boy, play } = recordingWalkScene(400);
    startBoyWalk(scene, 350, vi.fn());
    expect(play).toHaveBeenLastCalledWith('boy', 'walk-left');
    expect(boy.facing).toBe('left');
    advanceBoyWalk(scene, 0.1);
    expect(boy.x).toBeLessThan(400);
    expect(boy.x).toBeCloseTo(400 - WALK_SPEED_PX_PER_S * 0.1);
  });

  it('right_target_walk_right_faces_right: a target right of the boy increases x, plays walk-right and faces right', () => {
    // Given the boy at x 10 facing left and a walk target at x 60,
    // When the walk starts and one 0.1 s step runs,
    // Then x increases, walk-right is played and the boy faces right.
    const { scene, boy, play } = recordingWalkScene(10);
    boy.facing = 'left';
    startBoyWalk(scene, 60, vi.fn());
    expect(play).toHaveBeenLastCalledWith('boy', 'walk-right');
    expect(boy.facing).toBe('right');
    advanceBoyWalk(scene, 0.1);
    expect(boy.x).toBeGreaterThan(10);
    expect(boy.x).toBeCloseTo(10 + WALK_SPEED_PX_PER_S * 0.1);
  });

  it('retarget_midwalk_no_snap: a retarget to the left keeps x, then the next step moves at most one step and clip and facing flip', () => {
    // Given the boy walking right toward x 300 and advanced twice by 0.1 s steps,
    // When a new target at x 0 (left of the boy) replaces it mid-walk and one 0.1 s step runs,
    // Then x is unchanged by the start, the next step moves at most WALK_SPEED_PX_PER_S * 0.1 px left,
    // and walk-left is played and the boy faces left.
    const { scene, boy, play } = recordingWalkScene(100);
    startBoyWalk(scene, 300, vi.fn());
    advanceBoyWalk(scene, 0.1);
    advanceBoyWalk(scene, 0.1);
    const xBeforeRetarget = boy.x;
    expect(play).toHaveBeenLastCalledWith('boy', 'walk-right');

    startBoyWalk(scene, 0, vi.fn());
    expect(boy.x).toBe(xBeforeRetarget);
    expect(play).toHaveBeenLastCalledWith('boy', 'walk-left');
    expect(boy.facing).toBe('left');

    advanceBoyWalk(scene, 0.1);
    expect(boy.x).toBeLessThan(xBeforeRetarget);
    expect(xBeforeRetarget - boy.x).toBeLessThanOrEqual(WALK_SPEED_PX_PER_S * 0.1 + 1e-9);
  });

  it('arrival_plays_idle_with_facing: on arrival the boy stands exactly on the target, plays idle and keeps the walk facing', () => {
    // Given the boy at x 50 walking left to an object at x 20 (side stop 26, the right side since 50 > 20) and one 0.1 s step has run,
    // When the walk arrives, Then x equals the side stop 26, idle is played and the boy keeps facing left (toward the object).
    const { scene, boy, play } = recordingWalkScene(50);
    startBoyWalk(scene, fakeTarget(20), vi.fn());
    advanceBoyWalk(scene, 0.1);
    expect(boy.x).not.toBe(26);
    arriveWalkAt(scene, 'fake-object');
    expect(boy.x).toBe(26);
    expect(play).toHaveBeenLastCalledWith('boy', 'idle');
    expect(boy.facing).toBe('left');
    expect(useSessionStore.getState().boy).toEqual({ x: 26, facing: 'left' });
  });
});

describe('retarget and same-spot', () => {
  it('retarget_midwalk_no_snap: after a mid-walk retarget to x 50 the next step moves at most WALK_SPEED_PX_PER_S * 0.1 from the current x, facing left and clip walk-left', () => {
    // Given a walk to x 400 started from x 100 that has run for 0.5 s,
    // When startBoyWalk retargets to x 50 and 0.1 s of walking runs,
    // Then the boy moves at most WALK_SPEED_PX_PER_S * 0.1 from the x recorded before the retarget,
    // and facing is 'left' and the clip played is walk-left.
    const { scene, boy, play } = recordingWalkScene(100);
    startBoyWalk(scene, 400, vi.fn());
    advanceBoyWalk(scene, 0.5);
    const xRecorded = boy.x;
    startBoyWalk(scene, 50, vi.fn());
    advanceBoyWalk(scene, 0.1);
    expect(Math.abs(boy.x - xRecorded)).toBeLessThanOrEqual(WALK_SPEED_PX_PER_S * 0.1 + 1e-9);
    expect(boy.facing).toBe('left');
    expect(play).toHaveBeenLastCalledWith('boy', 'walk-left');
  });

  it('same_spot_click_noop: a click on the idle boy x 200 leaves clip, facing, x and session.seq unchanged', () => {
    // Given the boy idle at x 200 facing left with no walk pending,
    // When startBoyWalk is called with x 200,
    // Then no clip is played and facing, x and session.seq are unchanged.
    const { scene, boy, play } = recordingWalkScene(200);
    boy.facing = 'left';
    const clipCallsBefore = play.mock.calls.length;
    const seqBefore = scene.session.seq;
    startBoyWalk(scene, 200, vi.fn());
    expect(play.mock.calls.length).toBe(clipCallsBefore);
    expect(boy.facing).toBe('left');
    expect(boy.x).toBe(200);
    expect(scene.session.seq).toBe(seqBefore);
  });
});

describe('numeric floor walk', () => {
  // A scene with a boy that has a y, so the walk can be checked to leave y unchanged, and a recording characters.play.
  function numericWalkScene(startX: number) {
    const boy = { x: startX, y: 50, facing: 'right' as WalkFacing, walkTo: vi.fn() };
    const play = vi.fn();
    const scene: BoyWalkScene = {
      boy,
      session: { seq: 0 },
      stepper: createSpyStepper(),
      characters: { play } as unknown as BoyWalkScene['characters'],
    };
    return { scene, boy, play };
  }

  it('walks right from x 100 to x 300 in strictly increasing steps, y unchanged, then idle facing right', () => {
    // Given the boy at x 100, y 50 and a numeric target of 300,
    // When startBoyWalk starts and advanceBoyWalk(0.1) runs until the walk arrives,
    // Then x strictly increases each step, ends exactly at 300, y stays 50, walk-right is played then idle, and facing is right.
    const { scene, boy, play } = numericWalkScene(100);
    const onArrive = vi.fn();
    startBoyWalk(scene, 300, onArrive);
    const xs: number[] = [boy.x];
    for (let i = 0; i < 200 && boy.x !== 300; i++) {
      advanceBoyWalk(scene, 0.1);
      xs.push(boy.x);
    }
    for (let i = 1; i < xs.length; i++) expect(xs[i]).toBeGreaterThan(xs[i - 1]);
    expect(boy.x).toBe(300);
    expect(boy.y).toBe(50);
    expect(onArrive).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenNthCalledWith(1, 'boy', 'walk-right');
    expect(play).toHaveBeenLastCalledWith('boy', 'idle');
    expect(boy.facing).toBe('right');
  });

  it('walks left from x 300 to x 100 with walk-left and facing left, x decreasing each step', () => {
    // Given the boy at x 300, y 50 and a numeric target of 100,
    // When startBoyWalk starts and advanceBoyWalk(0.1) runs until the walk arrives,
    // Then x strictly decreases each step, ends exactly at 100, walk-left is played, and facing is left.
    const { scene, boy, play } = numericWalkScene(300);
    startBoyWalk(scene, 100, vi.fn());
    const xs: number[] = [boy.x];
    for (let i = 0; i < 200 && boy.x !== 100; i++) {
      advanceBoyWalk(scene, 0.1);
      xs.push(boy.x);
    }
    for (let i = 1; i < xs.length; i++) expect(xs[i]).toBeLessThan(xs[i - 1]);
    expect(boy.x).toBe(100);
    expect(play).toHaveBeenCalledWith('boy', 'walk-left');
    expect(boy.facing).toBe('left');
    expect(play).toHaveBeenLastCalledWith('boy', 'idle');
  });

  it('numeric targets are not clamped: -500 ends at -500 and 5000 ends at 5000', () => {
    // Given the boy at x 100 walking to a numeric target of -500, and then to 5000,
    // When advanceBoyWalk(0.1) runs until each walk arrives,
    // Then the boy ends exactly on -500 for the first walk and exactly on 5000 for the second.
    const low = numericWalkScene(100);
    startBoyWalk(low.scene, -500, vi.fn());
    for (let i = 0; i < 1000 && low.boy.x !== -500; i++) advanceBoyWalk(low.scene, 0.1);
    expect(low.boy.x).toBe(-500);

    const high = numericWalkScene(100);
    startBoyWalk(high.scene, 5000, vi.fn());
    for (let i = 0; i < 1000 && high.boy.x !== 5000; i++) advanceBoyWalk(high.scene, 0.1);
    expect(high.boy.x).toBe(5000);
  });

  it('a click after a walk past the floor edge still starts a walk: after reaching 5000 a target of 200 walks back left', () => {
    // Given the boy walks to a numeric target of 5000 and arrives there,
    // When a later numeric target of 200 is started,
    // Then walk-left is played, facing is left, and the boy walks to 200 and arrives once.
    const { scene, boy, play } = numericWalkScene(100);
    startBoyWalk(scene, 5000, vi.fn());
    for (let i = 0; i < 1000 && boy.x !== 5000; i++) advanceBoyWalk(scene, 0.1);
    expect(boy.x).toBe(5000);
    play.mockClear();
    const onArrive = vi.fn();
    startBoyWalk(scene, 200, onArrive);
    expect(play).toHaveBeenLastCalledWith('boy', 'walk-left');
    expect(boy.facing).toBe('left');
    for (let i = 0; i < 1000 && boy.x !== 200; i++) advanceBoyWalk(scene, 0.1);
    expect(boy.x).toBe(200);
    expect(onArrive).toHaveBeenCalledTimes(1);
  });

  it('moves WALK_SPEED_PX_PER_S * 0.1 in one 0.1 s step for targets 50 px and 400 px away', () => {
    // Given the boy at x 0 and numeric targets 50 px and 400 px to the right,
    // When one advanceBoyWalk(0.1) step runs for each target,
    // Then the boy moves WALK_SPEED_PX_PER_S * 0.1 px in each case.
    for (const distance of [50, 400]) {
      const { scene, boy } = numericWalkScene(0);
      startBoyWalk(scene, distance, vi.fn());
      advanceBoyWalk(scene, 0.1);
      expect(boy.x).toBeCloseTo(WALK_SPEED_PX_PER_S * 0.1);
    }
  });
});

describe('retarget and same-spot', () => {
  // A scene with a play spy on the character layer, so clip changes are observable.
  function retargetScene(startX: number) {
    const boy = { x: startX, y: 50, facing: 'right' as WalkFacing, walkTo: vi.fn() };
    const play = vi.fn();
    const scene: BoyWalkScene = {
      boy,
      session: { seq: 0 },
      stepper: createSpyStepper(),
      characters: { play } as unknown as BoyWalkScene['characters'],
    };
    return { scene, boy, play };
  }

  it('a mid-walk retarget moves at most WALK_SPEED_PX_PER_S * 0.1 from the current x, faces left and plays walk-left', () => {
    // Given the boy walking right toward x 400 from x 100, and 0.5 s later he is at x 130 (recorded),
    // When startBoyWalk retargets to x 50 and advanceBoyWalk(0.1) runs once,
    // Then the new x differs from the recorded x by at most WALK_SPEED_PX_PER_S * 0.1,
    // and facing is 'left' and the last clip played is 'walk-left'.
    const { scene, boy, play } = retargetScene(100);
    startBoyWalk(scene, 400, vi.fn());
    advanceBoyWalk(scene, 0.5);
    const recordedX = boy.x;
    startBoyWalk(scene, 50, vi.fn());
    advanceBoyWalk(scene, 0.1);
    expect(Math.abs(boy.x - recordedX)).toBeLessThanOrEqual(WALK_SPEED_PX_PER_S * 0.1);
    expect(boy.facing).toBe('left');
    expect(play).toHaveBeenLastCalledWith('boy', 'walk-left');
  });

  it('a click on his own x while idle at x 200 changes no clip, facing, x or session seq', () => {
    // Given the boy idle at x 200 with facing 'left' and session seq 0,
    // When startBoyWalk is called with a numeric target of 200,
    // Then no clip is played, facing stays 'left', x stays 200, and session.seq stays 0.
    const { scene, boy, play } = retargetScene(200);
    boy.facing = 'left';
    startBoyWalk(scene, 200, vi.fn());
    expect(play).not.toHaveBeenCalled();
    expect(boy.facing).toBe('left');
    expect(boy.x).toBe(200);
    expect(scene.session.seq).toBe(0);
  });

  it('a non-finite target (NaN or Infinity) starts no walk, changes no x, facing, clip or session seq', () => {
    // Given the boy idle at x 200 with facing 'left' and session seq 0,
    // When startBoyWalk is called with NaN and then with Infinity,
    // Then no clip is played, no walk is requested, facing stays 'left', x stays 200, session.seq stays 0 and onArrive never runs.
    for (const target of [Number.NaN, Number.POSITIVE_INFINITY]) {
      const { scene, boy, play } = retargetScene(200);
      boy.facing = 'left';
      const onArrive = vi.fn();
      startBoyWalk(scene, target, onArrive);
      expect(play).not.toHaveBeenCalled();
      expect(boy.walkTo).not.toHaveBeenCalled();
      expect(boy.facing).toBe('left');
      expect(boy.x).toBe(200);
      expect(scene.session.seq).toBe(0);
      expect(onArrive).not.toHaveBeenCalled();
    }
  });
});

// A scene whose boy also carries a y, so the test can check that the walk never changes it.
function yWalkScene(startX: number) {
  const boy = { x: startX, y: 50, facing: 'right' as WalkFacing, walkTo: vi.fn() };
  const play = vi.fn();
  const scene: BoyWalkScene = {
    boy,
    session: { seq: 0 },
    stepper: createSpyStepper(),
    characters: { play } as unknown as BoyWalkScene['characters'],
  };
  return { scene, boy, play };
}

describe('REQ-468 walk direction, speed and arrival', () => {
  const FRAME_S = 1 / 60;

  it.each([
    { label: 'right to 300', startX: 100, target: 300, direction: 1, clip: 'walk-right', facing: 'right' },
    { label: 'left to 100', startX: 300, target: 100, direction: -1, clip: 'walk-left', facing: 'left' },
    { label: 'right beyond FLOOR_MAX_X', startX: 400, target: 900, direction: 1, clip: 'walk-right', facing: 'right' },
    { label: 'left beyond FLOOR_MIN_X', startX: 100, target: -50, direction: -1, clip: 'walk-left', facing: 'left' },
  ])('walks $label monotonically, keeps y, stops exactly on the target and idles facing the walk',({ startX, target, direction, clip, facing }) => {
    // Given the boy at startX with y 50 and a walk to target,
    // When the walk runs with 1/60 s steps until it arrives,
    // Then x moves strictly in the walk direction every step, y never changes, the final x equals target,
    // the walk clip matches the direction, and on arrival idle is played with facing equal to the walked direction.
    const { scene, boy, play } = yWalkScene(startX);
    const expectedEnd = target;
    startBoyWalk(scene, target, vi.fn());
    expect(play).toHaveBeenLastCalledWith('boy', clip);
    expect(boy.facing).toBe(facing);

    let prev = boy.x;
    for (let i = 0; i < 5000 && boy.x !== expectedEnd; i++) {
      advanceBoyWalk(scene, FRAME_S);
      expect(boy.y).toBe(50);
      if (boy.x !== prev) expect(Math.sign(boy.x - prev)).toBe(direction);
      prev = boy.x;
    }
    expect(boy.x).toBe(expectedEnd);
    expect(play).toHaveBeenLastCalledWith('boy', 'idle');
    expect(boy.facing).toBe(facing);
  });

  it.each([
    { distance: 50, startX: 0, target: 50 },
    // The 500 px walk runs from -250 to 250; targets are not clamped, so the walk ends exactly on the target.
    { distance: 500, startX: -250, target: 250 },
  ])('speed: each step moves the boy WALK_SPEED_PX_PER_S * dt for a $distance px walk, and the arrival step lands exactly on the target', ({ startX, target }) => {
    // Given the boy at startX and a walk to target (a walk of distance px), When advanceBoyWalk runs with dt 1/60 s,
    // Then every step that does not arrive moves WALK_SPEED_PX_PER_S * dt px, and the arrival step sets x to the target.
    const { scene, boy } = yWalkScene(startX);
    startBoyWalk(scene, target, vi.fn());
    const perStep = WALK_SPEED_PX_PER_S * FRAME_S;
    let steps = 0;
    while (boy.x !== target && steps < 5000) {
      const before = boy.x;
      advanceBoyWalk(scene, FRAME_S);
      steps++;
      if (boy.x !== target) expect(boy.x - before).toBeCloseTo(perStep, 9);
    }
    expect(boy.x).toBe(target);
    expect(steps).toBeGreaterThan(0);
  });
});

describe('REQ-471 numeric walks: direction, steady speed and retarget (UNIT-970)', () => {
  const DT_S = 1 / 60;
  const perStep = WALK_SPEED_PX_PER_S * DT_S;

  // A boy and scene for numeric walks: walkTo is a no-op because advanceBoyWalk drives x; characters records clips.
  function numericScene(startX: number, facing: WalkFacing = 'right') {
    const characters = { play: vi.fn(), interactThenIdle: vi.fn() };
    const boy = { x: startX, y: 240, facing, walkTo: vi.fn() };
    const scene = { boy, session: { seq: 0 }, stepper: createSpyStepper(), characters } as unknown as BoyWalkScene;
    return { scene, boy, characters };
  }

  it.each([
    { label: 'right 50 px', startX: 100, target: 150, dir: 'right' as WalkFacing },
    { label: 'left 50 px', startX: 200, target: 150, dir: 'left' as WalkFacing },
    { label: 'right 500 px with a target past FLOOR_MAX_X', startX: -20, target: 900, dir: 'right' as WalkFacing },
    { label: 'left 500 px with a target before FLOOR_MIN_X', startX: 500, target: -100, dir: 'left' as WalkFacing },
  ])('numeric walk goes toward target at steady speed: $label', ({ startX, target, dir }) => {
    // Given a boy at startX and a numeric walk to target, When advanceBoyWalk runs with dt 1/60 s,
    // Then each step moves WALK_SPEED_PX_PER_S * dt in the walk direction, y stays fixed, the clip is walk-right or walk-left,
    // and the boy ends exactly on the target, idle and facing the walk direction.
    const { scene, boy, characters } = numericScene(startX);
    const onArrive = vi.fn();
    const finalX = target;
    const sign = dir === 'right' ? 1 : -1;
    startBoyWalk(scene, target, onArrive);
    expect(characters.play).toHaveBeenLastCalledWith('boy', dir === 'right' ? 'walk-right' : 'walk-left');
    let steps = 0;
    while (boy.x !== finalX && steps < 5000) {
      const before = boy.x;
      advanceBoyWalk(scene, DT_S);
      steps++;
      const delta = boy.x - before;
      expect(boy.y).toBe(240);
      expect(Math.sign(delta)).toBe(sign);
      // The arrival step snaps onto the target inside ARRIVAL_PX, so only the steps before it are exact.
      if (boy.x !== finalX) expect(delta * sign).toBeCloseTo(perStep, 9);
    }
    expect(boy.x).toBe(finalX);
    expect(boy.y).toBe(240);
    expect(steps).toBeGreaterThan(0);
    expect(boy.facing).toBe(dir);
    expect(characters.play).toHaveBeenLastCalledWith('boy', 'idle');
    expect(onArrive).toHaveBeenCalledTimes(1);
  });

  it('retarget mid-walk: a click after two steps walks from the current boy.x with |delta x| <= WALK_SPEED_PX_PER_S * dt', () => {
    // Given a walk right toward 400 advanced two steps, When startBoyWalk is called to x 20,
    // Then the next step moves at most WALK_SPEED_PX_PER_S * dt from the current x, toward 20, and the walk ends on 20.
    const { scene, boy, characters } = numericScene(100);
    startBoyWalk(scene, 400, vi.fn());
    advanceBoyWalk(scene, DT_S);
    advanceBoyWalk(scene, DT_S);
    const xBefore = boy.x;
    const onArrive = vi.fn();
    startBoyWalk(scene, 20, onArrive);
    advanceBoyWalk(scene, DT_S);
    expect(Math.abs(boy.x - xBefore)).toBeLessThanOrEqual(perStep + 1e-9);
    expect(boy.x).toBeLessThan(xBefore);
    expect(characters.play).toHaveBeenLastCalledWith('boy', 'walk-left');
    expect(boy.facing).toBe('left');
    let steps = 0;
    while (boy.x !== 20 && steps < 5000) {
      advanceBoyWalk(scene, DT_S);
      steps++;
    }
    expect(boy.x).toBe(20);
    expect(onArrive).toHaveBeenCalledTimes(1);
    expect(characters.play).toHaveBeenLastCalledWith('boy', 'idle');
  });

  it('retarget after arrival: a click after the walk arrived walks the boy again', () => {
    // Given a finished walk that arrived at x 130, When startBoyWalk is called to x 200 and one step runs,
    // Then the boy moves toward 200 by WALK_SPEED_PX_PER_S * dt and reaches 200.
    const { scene, boy, characters } = numericScene(100);
    startBoyWalk(scene, 130, vi.fn());
    let guard = 0;
    while (boy.x !== 130 && guard++ < 5000) advanceBoyWalk(scene, DT_S);
    expect(boy.x).toBe(130);
    const onArrive = vi.fn();
    startBoyWalk(scene, 200, onArrive);
    advanceBoyWalk(scene, DT_S);
    expect(boy.x).toBeCloseTo(130 + perStep, 9);
    expect(characters.play).toHaveBeenLastCalledWith('boy', 'walk-right');
    let steps = 0;
    while (boy.x !== 200 && steps < 5000) {
      advanceBoyWalk(scene, DT_S);
      steps++;
    }
    expect(boy.x).toBe(200);
    expect(onArrive).toHaveBeenCalledTimes(1);
  });

  it.each([102, 96])('retarget same-spot: a click to x %s (within ARRIVAL_PX of boy.x 100) changes neither animation nor x', (target) => {
    // Given the boy at x 100 facing left, When startBoyWalk is called to a target within ARRIVAL_PX of him,
    // Then no walk clip is played, walkTo is not called, facing and x are untouched, and onArrive never runs.
    const { scene, boy, characters } = numericScene(100, 'left');
    const onArrive = vi.fn();
    startBoyWalk(scene, target, onArrive);
    advanceBoyWalk(scene, DT_S);
    expect(characters.play).not.toHaveBeenCalled();
    expect(boy.walkTo).not.toHaveBeenCalled();
    expect(boy.x).toBe(100);
    expect(boy.facing).toBe('left');
    expect(onArrive).not.toHaveBeenCalled();
  });
});

// Floor click walks through the real startBoyWalk and the real createCharacters. Only Phaser is faked: the
// scene double builds the boy sprite, and the same scene object is the BoyWalkScene that startBoyWalk reads.
describe('floor click walkToX through real startBoyWalk and characters (UNIT-979)', () => {
  const DT_S = 1 / 60;
  const FLOOR_SPECS = [
    {
      id: 'boy',
      name: 'The Boy',
      position: { x: 150, y: 140 },
      scale: 1,
      layer: 'characters',
      animations: {
        idle: { asset: 'character:boy-sheet', animation: 'idle' },
        walk: { asset: 'character:boy-sheet', animation: 'walk-left' },
        interact: { asset: 'character:boy-sheet', animation: 'interact' },
      },
    },
  ] as unknown as Parameters<typeof createCharacters>[1];
  const FLOOR_MANIFEST = {
    version: 1,
    assets: [
      {
        id: 'character:boy-sheet',
        path: 'boy-sheet.png',
        type: 'spritesheet',
        frames: { frameWidth: 32, frameHeight: 48, frameCount: 13 },
        animations: {
          idle: { frames: [0, 1], frameRate: 4, repeat: -1 },
          'walk-right': { frames: [2, 3, 4, 5], frameRate: 8, repeat: -1 },
          'walk-left': { frames: [6, 7, 8, 9], frameRate: 8, repeat: -1 },
          interact: { frames: [10, 11, 12], frameRate: 8, repeat: 0 },
        },
        origin: { x: 0.5, y: 1 },
      },
    ],
  } as unknown as Parameters<typeof createCharacters>[2];

  // A Phaser-shaped scene double at boy x startX. The boy's walkTo is a no-op: advanceBoyWalk drives the walk.
  function realWalkScene(startX: number) {
    const makeSprite = (): Record<string, unknown> => {
      const obj: Record<string, unknown> = {};
      for (const method of ['setOrigin', 'setScale', 'setDepth', 'setInteractive', 'play', 'once', 'removeAllListeners']) {
        obj[method] = vi.fn(() => obj);
      }
      obj.destroy = vi.fn();
      return obj;
    };
    const boy = { x: startX, y: 240, facing: 'right' as WalkFacing, walkTo: vi.fn() };
    const scene = {
      boy,
      session: { seq: 0 },
      stepper: createSpyStepper(),
      characters: null as ReturnType<typeof createCharacters> | null,
      add: { sprite: vi.fn(() => makeSprite()) },
      textures: { exists: vi.fn(() => true), remove: vi.fn() },
      anims: { exists: vi.fn(() => false), create: vi.fn(), generateFrameNumbers: vi.fn(() => []), remove: vi.fn() },
    };
    const characters = createCharacters(
      scene as unknown as Parameters<typeof createCharacters>[0],
      FLOOR_SPECS,
      FLOOR_MANIFEST,
      (id: string) => id,
      { bindCharacter: vi.fn() } as unknown as Parameters<typeof createCharacters>[4],
    );
    scene.characters = characters;
    return { scene: scene as unknown as BoyWalkScene, boy, characters };
  }

  it('floor click walkToX 385 from x=230 walks right to the clamped target via real startBoyWalk and characters', () => {
    // Given the boy at x 230 and a pending object walk with its x set to 200,
    const { scene, boy, characters } = realWalkScene(230);
    vi.mocked(performObjectAction).mockClear();
    selectPendingWalk(scene, 'fake-object', { x: 0, y: 0, width: 10, height: 10 });
    setPendingWalkX(scene, 200);
    expect(getPendingWalk(scene)).toBeDefined();
    const playSpy = vi.spyOn(characters, 'play');

    // When the character layer walks the boy to floor x 385 and the walk is advanced in 1/60 s steps,
    const onArrive = vi.fn();
    characters.walkTo(385, onArrive);
    const finalX = clampFloorX(385);
    let previous = boy.x;
    let steps = 0;
    while (boy.x !== finalX && steps < 5000) {
      advanceBoyWalk(scene, DT_S);
      // Then boy.x never decreases on the way to the target,
      expect(boy.x).toBeGreaterThanOrEqual(previous);
      previous = boy.x;
      steps++;
    }

    // and the boy ends at the clamped target, plays walk-right, and the pending walk is cleared,
    expect(boy.x).toBe(finalX);
    expect(finalX).toBe(385);
    // The walk start requests the walk-right clip; arrival then plays idle.
    expect(playSpy.mock.calls[0]).toEqual(['boy', 'walk-right']);
    expect(playSpy).toHaveBeenLastCalledWith('boy', 'idle');
    expect(boy.facing).toBe('right');
    expect(getPendingWalk(scene)).toBeUndefined();
    // no object action runs, and the arrival callback runs once.
    expect(performObjectAction).not.toHaveBeenCalled();
    expect(onArrive).toHaveBeenCalledTimes(1);
  });

  it('floor click walkToX -50 from x=230 walks exactly to -50 and walks left through real startBoyWalk and characters', () => {
    // Given the boy at x 230 and a pending object walk with its x set to 200,
    const { scene, boy, characters } = realWalkScene(230);
    vi.mocked(performObjectAction).mockClear();
    selectPendingWalk(scene, 'fake-object', { x: 0, y: 0, width: 10, height: 10 });
    setPendingWalkX(scene, 200);
    const playSpy = vi.spyOn(characters, 'play');

    // When the character layer walks the boy to floor x -50 and the walk is advanced in 1/60 s steps,
    const onArrive = vi.fn();
    characters.walkTo(-50, onArrive);
    const finalX = -50;
    let previous = boy.x;
    let steps = 0;
    while (boy.x !== finalX && steps < 5000) {
      advanceBoyWalk(scene, DT_S);
      // Then boy.x never increases on the way to the clamped target,
      expect(boy.x).toBeLessThanOrEqual(previous);
      previous = boy.x;
      steps++;
    }

    // and the boy ends at FLOOR_MIN_X, plays walk-left, and no object action or pending walk remains.
    expect(finalX).toBe(-50);
    expect(boy.x).toBe(-50);
    // The walk start requests the walk-left clip; arrival then plays idle.
    expect(playSpy.mock.calls[0]).toEqual(['boy', 'walk-left']);
    expect(playSpy).toHaveBeenLastCalledWith('boy', 'idle');
    expect(boy.facing).toBe('left');
    expect(getPendingWalk(scene)).toBeUndefined();
    expect(performObjectAction).not.toHaveBeenCalled();
    expect(onArrive).toHaveBeenCalledTimes(1);
  });
});

describe('REQ-480 retarget, steady speed and same-spot click', () => {
  // A scene that also records clip plays, built from the fake walk scene so the real boyWalk.ts runs.
  function walkScene(startX: number) {
    const fake = fakeWalkScene(startX);
    const play = vi.fn();
    const scene = { ...fake.scene, characters: { play } } as BoyWalkScene;
    return { fake, scene, play };
  }

  it('retarget mid-walk without jump', () => {
    // Given the boy walking right toward x 300 and one 100 ms step has run (x 6),
    // When startBoyWalk replaces the target with x 40 from the current x,
    // Then the boy does not jump on the call, the next step moves at most WALK_SPEED_PX_PER_S * dt,
    // the walk ends exactly at x 40, and the walk-right clip is the one played for the new target.
    const { fake, scene, play } = walkScene(0);
    startBoyWalk(scene, 300, vi.fn());
    advanceBoyWalk(scene, 0.1);
    const before = fake.boy.x;
    expect(before).toBeCloseTo(6, 9);

    const onArrive = vi.fn();
    startBoyWalk(scene, 40, onArrive);
    expect(fake.boy.x).toBe(before);

    advanceBoyWalk(scene, 0.1);
    expect(Math.abs(fake.boy.x - before)).toBeLessThanOrEqual(WALK_SPEED_PX_PER_S * 0.1 + 1e-9);
    expect(play).toHaveBeenLastCalledWith('boy', 'walk-right');

    for (let i = 0; i < 100 && fake.boy.x !== 40; i++) advanceBoyWalk(scene, 0.1);
    expect(fake.boy.x).toBe(40);
    expect(onArrive).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenLastCalledWith('boy', 'idle');
  });

  // The numeric floor target is clamped to FLOOR_MAX_X (480), so the 500 px walk starts at x -20 and ends at 480.
  function steadyWalk(startX: number, target: number) {
    // Given the boy at startX and a walk to x target (distance 50 px or 500 px),
    // When the walk is advanced in 0.1 s steps until it arrives,
    // Then every step before arrival moves exactly WALK_SPEED_PX_PER_S * 0.1 px, the last step is at most that,
    // and the boy ends exactly on the target.
    const { fake, scene } = walkScene(startX);
    startBoyWalk(scene, target, vi.fn());
    const stepPx = WALK_SPEED_PX_PER_S * 0.1;
    let previous = fake.boy.x;
    let steps = 0;
    while (fake.boy.x !== target && steps < 1000) {
      advanceBoyWalk(scene, 0.1);
      const delta = Math.abs(fake.boy.x - previous);
      if (fake.boy.x !== target) expect(delta).toBeCloseTo(stepPx, 9);
      else expect(delta).toBeLessThanOrEqual(stepPx + 1e-9);
      previous = fake.boy.x;
      steps++;
    }
    expect(fake.boy.x).toBe(target);
    expect(steps).toBeGreaterThan(0);
  }

  it('steady speed 50 px: each step moves WALK_SPEED_PX_PER_S * dt until arrival', () => {
    steadyWalk(0, 50);
  });

  it('steady speed 500 px: each step moves WALK_SPEED_PX_PER_S * dt until arrival', () => {
    steadyWalk(-20, 480);
  });

  it('click within ARRIVAL_PX starts no walk', () => {
    // Given the boy at x 100 idle,
    // When startBoyWalk is called with x 100 + ARRIVAL_PX and then with x 100 - ARRIVAL_PX,
    // Then walkTo is never called, no clip is played, boy.x stays 100 and the arrival callback never runs.
    const { fake, scene, play } = walkScene(100);
    const onArrive = vi.fn();
    startBoyWalk(scene, 100 + ARRIVAL_PX, onArrive);
    startBoyWalk(scene, 100 - ARRIVAL_PX, onArrive);
    expect(fake.boy.walkTo).not.toHaveBeenCalled();
    expect(play).not.toHaveBeenCalled();
    expect(fake.boy.x).toBe(100);
    expect(onArrive).not.toHaveBeenCalled();
  });
});

describe('floor walk arrival (REQ-484, UNIT-995)', () => {
  it('floor walk plays no interact: only walk-right then idle are played and no object action runs', () => {
    // Given a boy at x 0 with a characters double whose play calls are recorded, and a numeric floor walk to x 100,
    // When the walk runs to arrival,
    // Then the played clips are exactly walk-right then idle, and performObjectAction is never called.
    const fake = fakeWalkScene(0);
    const play = vi.fn();
    const scene = { ...fake.scene, characters: { play } } as unknown as BoyWalkScene;
    vi.mocked(performObjectAction).mockClear();

    const onArrive = vi.fn();
    startBoyWalk(scene, 100, onArrive);
    fake.runUntilArrival();

    expect(play.mock.calls.map(([, name]) => name)).toEqual(['walk-right', 'idle']);
    expect(performObjectAction).not.toHaveBeenCalled();
    expect(onArrive).toHaveBeenCalledTimes(1);
  });
});

describe('floor walk direction and exact stop (REQ-483)', () => {
  const DT_S = 1 / 60;

  // A fake scene: the boy at x with y 50 facing right, and a character layer that records its clip plays.
  function sceneAt(x: number) {
    const boy = { x, y: 50, facing: 'right' as WalkFacing, walkTo: vi.fn() };
    const characters = { play: vi.fn() };
    const scene = {
      boy,
      session: createBoyWalkSession(),
      stepper: createSpyStepper(),
      characters,
    } as unknown as BoyWalkScene;
    return { scene, boy, characters };
  }

  // Advances the walk in DT_S steps until onArrive fires; returns the boy x before and after each step.
  function walkUntilArrival(scene: BoyWalkScene, boy: { x: number }, onArrive: ReturnType<typeof vi.fn>): number[] {
    const xs = [boy.x];
    for (let i = 0; i < 5000 && onArrive.mock.calls.length === 0; i++) {
      advanceBoyWalk(scene, DT_S);
      xs.push(boy.x);
    }
    return xs;
  }

  it('floor walk direction: right click from x 230 to 385 moves each step by 0 < delta <= WALK_SPEED_PX_PER_S * dt and stops exactly on 385', () => {
    // Given the boy at x 230 and y 50 facing right, When a floor walk to x 385 runs in 1/60 s steps until arrival,
    const right = sceneAt(230);
    const rightArrive = vi.fn();
    startBoyWalk(right.scene, 385, rightArrive);
    const rightXs = walkUntilArrival(right.scene, right.boy, rightArrive);

    // Then every step moves right by more than 0 and at most WALK_SPEED_PX_PER_S * dt, boy.y stays 50,
    for (let i = 1; i < rightXs.length; i++) {
      const delta = rightXs[i] - rightXs[i - 1];
      expect(delta).toBeGreaterThan(0);
      expect(delta).toBeLessThanOrEqual(WALK_SPEED_PX_PER_S * DT_S + 1e-9);
    }
    expect(right.boy.x).toBe(385);
    expect(right.boy.y).toBe(50);
    // and arrival plays idle, facing right, which sessionStore.boy holds,
    expect(right.characters.play).toHaveBeenLastCalledWith('boy', 'idle');
    expect(right.boy.facing).toBe('right');
    expect(useSessionStore.getState().boy).toEqual({ x: 385, facing: 'right' });
    expect(rightArrive).toHaveBeenCalledTimes(1);
  });

  it('floor walk direction: left click from x 230 to 100 decreases x on every step and stops exactly on 100 facing left', () => {
    // Given the boy at x 230 and y 50 facing right, When a floor walk to x 100 runs in 1/60 s steps until arrival,
    const left = sceneAt(230);
    const leftArrive = vi.fn();
    startBoyWalk(left.scene, 100, leftArrive);
    const leftXs = walkUntilArrival(left.scene, left.boy, leftArrive);

    // Then every step moves left by more than 0 and at most WALK_SPEED_PX_PER_S * dt, boy.y stays 50,
    for (let i = 1; i < leftXs.length; i++) {
      const delta = leftXs[i - 1] - leftXs[i];
      expect(delta).toBeGreaterThan(0);
      expect(delta).toBeLessThanOrEqual(WALK_SPEED_PX_PER_S * DT_S + 1e-9);
    }
    expect(left.boy.x).toBe(100);
    expect(left.boy.y).toBe(50);
    // and arrival plays idle, facing left, which sessionStore.boy holds.
    expect(left.characters.play).toHaveBeenLastCalledWith('boy', 'idle');
    expect(left.boy.facing).toBe('left');
    expect(useSessionStore.getState().boy).toEqual({ x: 100, facing: 'left' });
    expect(leftArrive).toHaveBeenCalledTimes(1);
  });

  it('floor walk to 5000 is not clamped: boy.x ends exactly at 5000', () => {
    // Given the boy at x 230 facing right, When a floor walk to x 5000 runs in 1/60 s steps until arrival,
    const clamped = sceneAt(230);
    const clampArrive = vi.fn();
    startBoyWalk(clamped.scene, 5000, clampArrive);
    const clampXs = walkUntilArrival(clamped.scene, clamped.boy, clampArrive);

    // Then boy.x strictly increases on every step and stops exactly at 5000, with y unchanged
    for (let i = 1; i < clampXs.length; i++) expect(clampXs[i]).toBeGreaterThan(clampXs[i - 1]);
    expect(clamped.boy.x).toBe(5000);
    expect(clamped.boy.y).toBe(50);
    expect(clampArrive).toHaveBeenCalledTimes(1);
  });
});

describe('UNIT-1000 retarget mid-walk and steady speed (REQ-486)', () => {
  // A fake walk scene that also records the clip played on the character layer.
  function clipScene(startX: number) {
    const fake = fakeWalkScene(startX);
    const play = vi.fn();
    const scene = { ...fake.scene, characters: { play } } as BoyWalkScene;
    return { fake, scene, play };
  }

  it('retargets mid-walk without a jump: the clip flips to walk-left, the next step moves at most WALK_SPEED_PX_PER_S * 0.1, and the walk ends exactly at 20', () => {
    // Given the boy at x 50 walking right toward x 300 after three 0.1 s steps (x 68),
    // When startBoyWalk replaces the target with x 20 (left of the boy) and one 0.1 s step runs,
    // Then the walk-left clip is played, the step moves at most WALK_SPEED_PX_PER_S * 0.1 px, and the boy ends exactly at 20.
    const { fake, scene, play } = clipScene(50);
    startBoyWalk(scene, 300, vi.fn());
    for (let i = 0; i < 3; i++) advanceBoyWalk(scene, 0.1);
    const recorded = fake.boy.x;

    const onArrive = vi.fn();
    startBoyWalk(scene, 20, onArrive);
    expect(play).toHaveBeenLastCalledWith('boy', 'walk-left');
    expect(fake.boy.x).toBe(recorded);

    advanceBoyWalk(scene, 0.1);
    expect(Math.abs(fake.boy.x - recorded)).toBeLessThanOrEqual(WALK_SPEED_PX_PER_S * 0.1 + 1e-9);

    for (let i = 0; i < 100 && fake.boy.x !== 20; i++) advanceBoyWalk(scene, 0.1);
    expect(fake.boy.x).toBe(20);
    expect(onArrive).toHaveBeenCalledTimes(1);
  });

  it.each([
    { distance: 50, target: 50 },
    { distance: 500, target: 500 },
  ])('steady speed for a $distance px walk from x 0: one 0.1 s step moves boy.x exactly WALK_SPEED_PX_PER_S * 0.1', ({ target }) => {
    // Given the boy at x 0 and a walk to target (50 px or 500 px, clamped to the floor),
    // When startBoyWalk is called and one advanceBoyWalk step of dt 0.1 s runs,
    // Then boy.x equals WALK_SPEED_PX_PER_S * 0.1, whatever the distance.
    const { fake, scene } = clipScene(0);
    startBoyWalk(scene, target, vi.fn());
    advanceBoyWalk(scene, 0.1);
    expect(fake.boy.x).toBe(WALK_SPEED_PX_PER_S * 0.1);
  });
});

describe('UNIT-1018 walk direction, clip, facing and arrival idle (REQ-495)', () => {
  it.each([
    { name: 'right', startX: 300, target: 500, clip: 'walk-right', facing: 'right' as WalkFacing, dir: 1 },
    { name: 'left', startX: 300, target: 100, clip: 'walk-left', facing: 'left' as WalkFacing, dir: -1 },
  ])('walks right and left with matching clip and facing: target $target ($name)', ({ startX, target, clip, facing, dir }) => {
    // Given the boy at x 300 on the floor line with a play spy and a walk session,
    // When startBoyWalk targets x $target and advanceBoyWalk steps 0.1 s until arrival,
    // Then boy.x moves strictly toward the target each step and lands on it, the walk plays $clip facing $facing,
    // arrival plays idle with that facing, and no interact or idle plays while moving.
    const boy = { x: startX, y: 100, facing: 'right' as WalkFacing, walkTo: vi.fn() };
    const play = vi.fn();
    const scene: BoyWalkScene = {
      boy,
      session: createBoyWalkSession(),
      stepper: createSpyStepper(),
      characters: { play } as unknown as BoyWalkScene['characters'],
    };
    const onArrive = vi.fn();
    startBoyWalk(scene, target, onArrive);
    expect(play.mock.calls[0]).toEqual(['boy', clip]);
    expect(boy.facing).toBe(facing);

    const xs: number[] = [boy.x];
    for (let i = 0; i < 200 && onArrive.mock.calls.length === 0; i++) {
      advanceBoyWalk(scene, 0.1);
      xs.push(boy.x);
      if (onArrive.mock.calls.length === 0) {
        // While moving only the walk clip is played: no idle or interact.
        for (const call of play.mock.calls) expect(call).toEqual(['boy', clip]);
      }
    }
    expect(onArrive).toHaveBeenCalledTimes(1);
    expect(xs[xs.length - 1]).toBe(target);
    for (let i = 1; i < xs.length; i++) expect(dir * (xs[i] - xs[i - 1])).toBeGreaterThan(0);
    expect(boy.y).toBe(100);
    expect(boy.facing).toBe(facing);
    expect(play.mock.calls[play.mock.calls.length - 1]).toEqual(['boy', 'idle']);
  });
});

describe('side stop, facing and idle on arrival (REQ-497)', () => {
  // The clicked object's click area: the same interactionBounds rectangle the desk fixture above uses.
  const AREA = { x: 100, y: 0, width: 40, height: 20 };
  // UNIT-1020 step 1: the side stop sits at most 8 px (SIDE_GAP_PX) from the area edge nearest the boy.
  const MAX_SIDE_GAP_PX = 8;
  type SideStopFn = (object: Parameters<typeof startBoyWalk>[1], boyX: number) => number;
  // Resolved on each call, so a missing export fails only the side-stop test, not the whole file.
  const sideStopX = (object: Parameters<typeof startBoyWalk>[1], boyX: number): number =>
    (boyWalkModule as unknown as { sideStopX: SideStopFn }).sideStopX(object, boyX);
  const object = {
    spec: { id: 'desk', position: { x: 50, y: 0 }, interactionBounds: AREA, actions: [{ id: 'inspect' }] },
  } as unknown as Parameters<typeof startBoyWalk>[1];

  // Starts the object walk from startX and steps advanceBoyWalk at 60 fps until onArrive fires.
  function walkUntilArrival(startX: number) {
    const fake = fakeWalkScene(startX);
    const play = vi.fn();
    const scene: BoyWalkScene = { ...fake.scene, characters: { play } as unknown as BoyWalkScene['characters'] };
    const onArrive = vi.fn();
    startBoyWalk(scene, object, onArrive);
    for (let i = 0; i < 2000 && onArrive.mock.calls.length === 0; i++) advanceBoyWalk(scene, 1 / 60);
    return { boy: fake.boy, play, onArrive };
  }

  it('stops at sideStopX on the near side and faces the object', () => {
    // Given the object's click area at x 100 to 140, When the boy starts left of it (x 0) or right of it (x 300) and walks until arrival,
    // Then boy.x equals sideStopX for his start x, stays within 8 px of the near edge and outside the area,
    // faces right when stopped on the left and left when stopped on the right, and the last clip played is idle.
    const left = walkUntilArrival(0);
    expect(left.onArrive, 'left arrival').toHaveBeenCalledTimes(1);
    expect(left.boy.x, 'left stop x').toBe(sideStopX(object, 0));
    expect(left.boy.x, 'left stop outside the area').toBeLessThan(AREA.x);
    expect(Math.abs(AREA.x - left.boy.x), 'left gap to edge').toBeLessThanOrEqual(MAX_SIDE_GAP_PX);
    expect(left.boy.facing, 'left facing').toBe('right');
    expect(left.play.mock.calls.at(-1), 'left last clip').toEqual(['boy', 'idle']);

    const right = walkUntilArrival(300);
    expect(right.onArrive, 'right arrival').toHaveBeenCalledTimes(1);
    expect(right.boy.x, 'right stop x').toBe(sideStopX(object, 300));
    expect(right.boy.x, 'right stop outside the area').toBeGreaterThan(AREA.x + AREA.width);
    expect(Math.abs(right.boy.x - (AREA.x + AREA.width)), 'right gap to edge').toBeLessThanOrEqual(MAX_SIDE_GAP_PX);
    expect(right.boy.facing, 'right facing').toBe('left');
    expect(right.play.mock.calls.at(-1), 'right last clip').toEqual(['boy', 'idle']);
  });
});

describe('UNIT-1031 stop point, facing and idle beside an object (REQ-501)', () => {
  // A fake object whose click area is [x, x + width]; startBoyWalk reads spec.id, spec.position and spec.interactionBounds.
  function objectWithArea(x: number, width: number) {
    return {
      spec: { id: 'stop-object', position: { x, y: 0 }, interactionBounds: { x, y: 0, width, height: 40 } },
    } as unknown as Parameters<typeof startBoyWalk>[1];
  }

  // Starts the object walk from startX and steps advanceBoyWalk by 0.1 s until onArrive fires; clip plays are recorded.
  function walkBesideObject(startX: number, object: Parameters<typeof startBoyWalk>[1]) {
    const fake = fakeWalkScene(startX);
    const play = vi.fn();
    const scene: BoyWalkScene = { ...fake.scene, characters: { play } as unknown as BoyWalkScene['characters'] };
    const onArrive = vi.fn();
    startBoyWalk(scene, object, onArrive);
    for (let i = 0; i < 1000 && onArrive.mock.calls.length === 0; i++) advanceBoyWalk(scene, 0.1);
    return { boy: fake.boy, play, onArrive };
  }

  it('stops on the left side of a right-hand object facing right', () => {
    // Given an object whose click area spans x 200 to 240, to the right of the boy at x 0,
    // When startBoyWalk targets the object and the boy walks until arrival,
    // Then onArrive runs once, boy.x is at or left of 200 and within SIDE_GAP_PX of it,
    // boy.facing is 'right', and the last clip played is idle.
    const left = 200;
    const run = walkBesideObject(0, objectWithArea(left, 40));
    expect(run.onArrive, 'arrival').toHaveBeenCalledTimes(1);
    expect(run.boy.x, 'stop x is left of the click area').toBeLessThanOrEqual(left);
    expect(left - run.boy.x, 'stop gap to left edge').toBeLessThanOrEqual(SIDE_GAP_PX);
    expect(run.boy.facing, 'facing').toBe('right');
    expect(run.play.mock.calls.at(-1), 'last clip').toEqual(['boy', 'idle']);
  });

  it('stops on the right side of a left-hand object facing left', () => {
    // Given an object whose click area spans x 100 to 140, to the left of the boy at x 300,
    // When startBoyWalk targets the object and the boy walks until arrival,
    // Then onArrive runs once, boy.x is at or right of 140 and within SIDE_GAP_PX of it,
    // boy.facing is 'left', and the last clip played is idle.
    const right = 140;
    const run = walkBesideObject(300, objectWithArea(100, right - 100));
    expect(run.onArrive, 'arrival').toHaveBeenCalledTimes(1);
    expect(run.boy.x, 'stop x is right of the click area').toBeGreaterThanOrEqual(right);
    expect(run.boy.x - right, 'stop gap to right edge').toBeLessThanOrEqual(SIDE_GAP_PX);
    expect(run.boy.facing, 'facing').toBe('left');
    expect(run.play.mock.calls.at(-1), 'last clip').toEqual(['boy', 'idle']);
  });
});
