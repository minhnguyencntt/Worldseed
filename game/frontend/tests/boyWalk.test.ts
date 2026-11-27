import { describe, it, expect, vi } from 'vitest';
import { walkLeftFrame, BOY_WALK_FRAMES, BOY_LEG_ROWS, BOY_ARM_ROWS } from '../src/art/boyWalk';
import {
  ARRIVAL_PX,
  WALK_SPEED_PX_PER_S,
  chooseWalkAnimation,
  createBoyWalkController,
  startBoyWalk,
  createBoyWalkDriver,
  stepTowards,
  stepWalk,
  walkThenAct,
  playArrivalInteract,
} from '../src/phaser/boyWalk';

type Frame = number[][];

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

describe('stepTowards walk speed and overshoot', () => {
  it('moves 60 px per second: one second of stepping advances the boy 60 px', () => {
    // Given the boy at x 0 walking toward x 1000 for 1000 ms,
    // When stepTowards is called, Then the boy advances exactly 60 px,
    // and the walk speed constant is 60 px per second with a 4 px arrival distance.
    expect(stepTowards(0, 1000, 1000)).toBe(60);
    expect(WALK_SPEED_PX_PER_S).toBe(60);
    expect(ARRIVAL_PX).toBe(4);
  });

  it('never overshoots: a step that would pass the target lands exactly on it', () => {
    // Given the boy 1 px short of x 60, or 10 px short of x 10 with a 1000 ms step,
    // When stepTowards is called, Then the result is the target itself, not past it.
    expect(stepTowards(59, 60, 1000)).toBe(60);
    expect(stepTowards(0, 10, 1000)).toBe(10);
  });
});

import * as boyWalkModule from '../src/phaser/boyWalk';

// The clock is mocked: every step in these tests uses one fixed 1000 ms interval.
const MOCKED_STEP_MS = 1000;

describe('REQ-2 stepTowards with a mocked 1000 ms step', () => {
  it('stepTowards moves 60 px per second', () => {
    // Given the boy at x 0 walking toward x 300 with a mocked 1000 ms step,
    // When stepTowards is called once, Then the returned x is exactly 60.
    expect(stepTowards(0, 300, MOCKED_STEP_MS)).toBe(60);
  });

  it('stepTowards never overshoots a 10 px target', () => {
    // Given the boy at x 0 walking toward x 10 with a mocked 1000 ms step,
    // When stepTowards is called, Then x is 10, and repeated steps keep x at 10.
    let x = stepTowards(0, 10, MOCKED_STEP_MS);
    expect(x).toBe(10);
    x = stepTowards(x, 10, MOCKED_STEP_MS);
    expect(x).toBe(10);
  });
});

describe('startBoyWalk facing and walk', () => {
  it('startBoyWalk sets facing before first step', () => {
    // Given a fake boy at x 10 facing left and a walk to targetX 40 with a fake walkTo that keeps the target,
    // When startBoyWalk is called, Then facing is 'right' before any step runs and the walk is aimed at 40,
    // and one 100 ms step moves the boy toward 40 (x increases, stays short of 40).
    let pending: { toX: number; onArrive: () => void } | null = null;
    const boy = {
      x: 10,
      facing: 'left' as 'left' | 'right',
      walkTo: vi.fn((toX: number, onArrive: () => void) => {
        pending = { toX, onArrive };
      }),
    };
    startBoyWalk(boy, 40, vi.fn());
    expect(boy.facing).toBe('right');
    expect(boy.walkTo).toHaveBeenCalledWith(40, expect.any(Function));
    expect(pending).not.toBeNull();
    boy.x = stepTowards(boy.x, pending!.toX, 100);
    expect(boy.x).toBeGreaterThan(10);
    expect(boy.x).toBeLessThan(40);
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

describe('createBoyWalkController arrival spec (REQ-3)', () => {
  it('reports arrival once when the boy is 3 px from the target and stepped twice', () => {
    // Given a controller with target x 100 and a spy arrival callback, and the boy at x 97 (3 px away),
    // When the controller is stepped, and then stepped again,
    // Then the spy is called exactly once.
    const spy = vi.fn();
    const c = createBoyWalkController(97, spy);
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
    const c = createBoyWalkController(100, spy);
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
    const c = createBoyWalkController(198, spy);
    c.setTarget(100);
    c.setTarget(200);
    c.update(0);
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe('createBoyWalkController arrival reporting', () => {
  it('arrival reported once: onArrive fires exactly once when the boy reaches the target within 4 px', () => {
    // Given a controller starting at x 0 with an onArrive spy,
    // When the target is set to 10 and update(1000) runs repeatedly past arrival,
    // Then onArrive has been called exactly once.
    const spy = vi.fn();
    const c = createBoyWalkController(0, spy);
    c.setTarget(10);
    for (let i = 0; i < 5; i++) c.update(1000);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('replaced target never reports: the abandoned target 100 never triggers onArrive', () => {
    // Given a controller at x 0 with an onArrive spy and a target of 100 that is replaced by 0,
    // When update runs after the target changes to 0 and then settles,
    // Then onArrive is called exactly once, and the boy stands at x 0 (not 100).
    const spy = vi.fn();
    const c = createBoyWalkController(0, spy);
    c.setTarget(100);
    c.update(100);
    c.setTarget(0);
    let x = 0;
    for (let i = 0; i < 3; i++) x = c.update(1000);
    expect(x).toBe(0);
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe('createBoyWalkDriver cancel', () => {
  it('new: test createBoyWalkDriver cancel stops arrival', () => {
    // Given a mocked boy whose walkTo keeps its arrival callback, and a driver that starts a walk to x 100,
    // When cancel() runs before the walk completes and the boy then arrives,
    // Then onArrive is not called after cancel.
    let arrive = null as (() => void) | null;
    const boy = {
      x: 0,
      facing: 'right' as const,
      walkTo: vi.fn((_toX: number, onArrive: () => void) => {
        arrive = onArrive;
      }),
    };
    const onArrive = vi.fn();
    const driver = createBoyWalkDriver(boy);
    driver.start(100, onArrive);
    expect(boy.walkTo).toHaveBeenCalledTimes(1);
    driver.cancel();
    arrive?.();
    expect(onArrive).not.toHaveBeenCalled();
  });
});

describe('stepWalk moves at WALK_SPEED and never overshoots', () => {
  it('stepWalk moves the boy 60 px in one second toward a target 100 px away', () => {
    // Given the boy at x 0 and a walk target at x 100, When one 1000 ms step runs,
    // Then the boy moves at WALK_SPEED = 60 px per second to x 60.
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

describe('walkThenAct arrival dispatch and interact-then-idle sequencing', () => {
  function mockBoy() {
    let arrive: (() => void) | null = null;
    const boy = {
      x: 0,
      facing: 'right' as 'left' | 'right',
      walkTo: vi.fn((_toX: number, onArrive: () => void) => {
        arrive = onArrive;
      }),
      interactThenIdle: vi.fn(),
    };
    return { boy, arrive: () => arrive };
  }

  it('walkThenAct calls onArrive exactly once on arrival', () => {
    // Given a mocked boy at x 0 and an onArrive spy, When walkThenAct walks to x 100 and the boy arrives,
    // Then onArrive has been called exactly once.
    const { boy, arrive } = mockBoy();
    const onArrive = vi.fn();
    walkThenAct(100, onArrive, boy);
    arrive()?.();
    expect(onArrive).toHaveBeenCalledTimes(1);
  });

  it('walkThenAct does not call onArrive a second time when the walk reports arrival again', () => {
    // Given a walkThenAct to x 100 whose walk callback fires twice,
    // When both arrivals are reported, Then onArrive is still called exactly once.
    const { boy, arrive } = mockBoy();
    const onArrive = vi.fn();
    walkThenAct(100, onArrive, boy);
    arrive()?.();
    arrive()?.();
    expect(onArrive).toHaveBeenCalledTimes(1);
  });

  it('walkThenAct runs onArrive before the interact play call', () => {
    // Given a mocked boy and walkThenAct to x 100, When the boy arrives,
    // Then onArrive is invoked before interactThenIdle, which starts interact.
    const { boy, arrive } = mockBoy();
    const onArrive = vi.fn();
    walkThenAct(100, onArrive, boy);
    arrive()?.();
    expect(onArrive).toHaveBeenCalledTimes(1);
    expect(boy.interactThenIdle).toHaveBeenCalledTimes(1);
    expect(onArrive.mock.invocationCallOrder[0]).toBeLessThan(boy.interactThenIdle.mock.invocationCallOrder[0]);
  });

  it('walkThenAct starts no interact or action before the boy arrives', () => {
    // Given a mocked boy walking to x 100 that has not yet arrived,
    // When walkThenAct has only started the walk, Then onArrive and interactThenIdle have not been called.
    const { boy } = mockBoy();
    const onArrive = vi.fn();
    walkThenAct(100, onArrive, boy);
    expect(onArrive).not.toHaveBeenCalled();
    expect(boy.interactThenIdle).not.toHaveBeenCalled();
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
