import { describe, it, expect, vi } from 'vitest';
import { createFakeWalk } from './helpers/fakeWalk';

vi.mock('../src/runtime/objectActions', () => ({ performObjectAction: vi.fn() }));

// BootScene's walk test replaces startBoyWalk with a spy that still runs the real mover, so the other
// tests in this file keep exercising the real boyWalk.ts behaviour.
vi.mock('../src/phaser/boyWalk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/phaser/boyWalk')>();
  return { ...actual, startBoyWalk: vi.fn(actual.startBoyWalk) };
});
// Phaser is replaced at the module boundary: BootScene only needs Phaser.Scene as a base class.
vi.mock('phaser', () => ({ default: { Scene: class {} } }));
import { BootScene } from '../src/phaser/BootScene';
import { walkLeftFrame, BOY_WALK_FRAMES, BOY_LEG_ROWS, BOY_ARM_ROWS } from '../src/art/boyWalk';
import {
  ARRIVAL_PX,
  WALK_SPEED_PX_PER_S,
  chooseWalkAnimation,
  clearPendingWalk,
  startBoyWalk,
  stepBoyWalkX,
  stepWalk,
  playArrivalInteract,
  type BoyWalkScene,
  type WalkFacing,
} from '../src/phaser/boyWalk';

type Frame = number[][];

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
  const scene: BoyWalkScene = { boy, session: { seq: 0 } };
  const runUntilArrival = () => {
    for (let i = 0; i < 100 && walk.toX !== null && boy.x !== walk.toX; i++) {
      boy.x = stepWalk(boy.x, walk.toX, 1000);
    }
    walk.onArrive?.();
  };
  return { scene, boy, walk, runUntilArrival };
}

const height = (f: Frame): number => f.length;
const width = (f: Frame): number => (f[0] ? f[0].length : 0);
const cell = (f: Frame, x: number, y: number): number => f[y][x];
const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);
const serialize = (f: Frame): string => f.map((row) => row.join(',')).join(';');

const left = BOY_WALK_FRAMES['walk-left'] as Frame[];
const right = BOY_WALK_FRAMES['walk-right'] as Frame[];

describe('boyWalk walk frames', () => {
  it('boyWalk walk frames: walk-left has 4 frames built by walkLeftFrame', () => {
    // Given the boyWalk module, When walk-left frames are read, Then there are four frames
    // and each equals walkLeftFrame for its phase.
    expect(left).toHaveLength(4);
    for (let n = 0; n < 4; n++) {
      expect(serialize(left[n])).toBe(serialize(walkLeftFrame(n as 0 | 1 | 2 | 3)));
    }
  });

  it('boyWalk walk frames: the 4 walk-left frames are pairwise distinct', () => {
    // Given the four walk-left frames, When their serialized grids are collected into a set,
    // Then the set has 4 entries.
    const frames = BOY_WALK_FRAMES['walk-left'] as Frame[];
    expect(new Set(frames.map(serialize)).size).toBe(4);
  });

  it('boyWalk walk frames: frames 0 and 2 differ in a leg row', () => {
    // Given walk-left frames 0 and 2, When the leg rows are compared, Then at least one leg cell differs.
    const f0 = left[0];
    const f2 = left[2];
    const w = width(f0);
    const diff = BOY_LEG_ROWS.some((y) => range(w).some((x) => cell(f0, x, y) !== cell(f2, x, y)));
    expect(diff).toBe(true);
  });

  it('boyWalk walk frames: frames 0 and 2 differ in an arm row', () => {
    // Given walk-left frames 0 and 2, When the arm rows are compared, Then at least one arm cell differs.
    const f0 = left[0];
    const f2 = left[2];
    const w = width(f0);
    const diff = BOY_ARM_ROWS.some((y) => range(w).some((x) => cell(f0, x, y) !== cell(f2, x, y)));
    expect(diff).toBe(true);
  });

  it('boyWalk walk frames: walk-right frame n mirrors walk-left frame n horizontally', () => {
    // Given walk-left and walk-right frames, When each walk-right frame n is compared cell by cell,
    // Then right[n] at (x, y) equals left[n] at (width - 1 - x, y).
    expect(right).toHaveLength(4);
    for (let n = 0; n < 4; n++) {
      const h = height(left[n]);
      const w = width(left[n]);
      expect(height(right[n])).toBe(h);
      expect(width(right[n])).toBe(w);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          expect(cell(right[n], x, y)).toBe(cell(left[n], w - 1 - x, y));
        }
      }
    }
  });

  it('walk-right lists exactly four frame indices', () => {
    // Given the walk-right frames in BOY_WALK_FRAMES, When their count is read,
    // Then there are exactly four frames.
    expect(BOY_WALK_FRAMES['walk-right']).toHaveLength(4);
  });

  it('walk-right frame n mirrors walk-left frame n', () => {
    // Given walk-left frame n and walk-right frame n from BOY_WALK_FRAMES, for n = 0..3,
    // When every row y and column x is compared, Then right[y][x] equals left[y][width - 1 - x].
    for (let n = 0; n < 4; n++) {
      const l = left[n];
      const r = right[n];
      const w = width(l);
      l.forEach((row, y) => row.forEach((_, x) => expect(r[y][x]).toBe(l[y][w - 1 - x])));
    }
  });

  it('walk-right grids are pairwise distinct', () => {
    // Given the four walk-right frames, When each grid is serialized with JSON.stringify
    // and the strings are collected into a set, Then the set has 4 entries.
    const keys = right.map((g) => JSON.stringify(g));
    expect(new Set(keys).size).toBe(4);
  });
});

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
    // Given a fake boy at x 10 facing left and a walk to targetX 40 with a fake walkTo that keeps the target,
    // When startBoyWalk is called, Then facing is 'right' before any step runs and the walk is aimed at 40,
    // and one 100 ms step moves the boy toward 40 (x increases, stays short of 40).
    const fake = fakeWalkScene(10);
    fake.boy.facing = 'left';
    const onArrive = vi.fn();
    startBoyWalk(fake.scene, fakeTarget(40), onArrive);
    expect(fake.boy.facing).toBe('right');
    expect(fake.boy.walkTo).toHaveBeenCalledWith(40, expect.any(Function));
    expect(fake.walk.toX).toBe(40);
    expect(onArrive).not.toHaveBeenCalled();
    fake.boy.x = stepBoyWalkX(fake.boy.x, fake.walk.toX!, 100 / 1000);
    expect(fake.boy.x).toBeGreaterThan(10);
    expect(fake.boy.x).toBeLessThan(40);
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
    // Given a controller with target x 100, the boy at x 100, and a spy arrival callback,
    // When the arrival step runs and then three more steps run with the boy at x 100,
    // Then the spy is still called exactly once.
    const spy = vi.fn();
    const c = createFakeWalk(100, spy);
    c.setTarget(100);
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
    // Given a controller at x 0 with an onArrive spy and a target of 100 that is replaced by 0,
    // When update runs after the target changes to 0 and then settles,
    // Then onArrive is called exactly once, and the boy stands at x 0 (not 100).
    const spy = vi.fn();
    const c = createFakeWalk(0, spy);
    c.setTarget(100);
    c.update(100);
    c.setTarget(0);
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

describe('startBoyWalk arrival dispatch and interact-then-idle sequencing', () => {
  it('startBoyWalk walks the boy to the target x and calls onArrive exactly once on arrival', () => {
    // Given a fake scene with the boy at x 0 and an onArrive spy, When startBoyWalk walks to target x 100
    // and the fake clock reaches it, Then the boy stands at x 100 and onArrive has been called exactly once.
    const fake = fakeWalkScene(0);
    const onArrive = vi.fn();
    startBoyWalk(fake.scene, fakeTarget(100), onArrive);
    expect(fake.boy.walkTo).toHaveBeenCalledWith(100, expect.any(Function));
    fake.runUntilArrival();
    expect(fake.boy.x).toBe(100);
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
    // Then the walk is pending: it asked for x 100 and onArrive has not run. When the boy arrives,
    // Then onArrive has run once, a repeated arrival does nothing, and the scene holds no walk state of its own.
    const fake = fakeWalkScene(0);
    const onArrive = vi.fn();
    startBoyWalk(fake.scene, fakeTarget(100), onArrive);
    expect(fake.walk.toX).toBe(100);
    expect(onArrive).not.toHaveBeenCalled();
    fake.runUntilArrival();
    expect(onArrive).toHaveBeenCalledTimes(1);
    fake.walk.onArrive?.();
    expect(onArrive).toHaveBeenCalledTimes(1);
    expect(Object.keys(fake.scene).sort()).toEqual(['boy', 'session']);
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
  const scene = { boy, session: { seq: 0 }, characters } as unknown as BoyWalkScene;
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
