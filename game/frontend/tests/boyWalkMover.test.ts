import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  WALK_SPEED,
  clearPendingWalk,
  setPendingWalkX,
  startBoyWalk,
  stepBoyWalkX,
  type BoyWalkScene,
} from '../src/phaser/boyWalk';
import { boyWalkUpdate } from '../src/phaser/boyWalkScene';

// Given the boy walk mover with a mocked clock, When the boy walks toward a target x,
// Then he moves at WALK_SPEED px per second and never passes the target.
describe('boyWalkMover: boy walks at WALK_SPEED toward the target x', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('WALK_SPEED is 60 px per second', () => {
    // Given the exported walk speed constant, When it is read, Then it is 60 px per second.
    expect(WALK_SPEED).toBe(60);
  });

  it('moves 60 px in one second from x 0 to target 300', () => {
    // Given the boy at x 0 walking to x 300, When one elapsed second is stepped,
    // Then x is 60.
    expect(stepBoyWalkX(0, 300, 1)).toBe(60);
  });

  it('advances on a mocked clock over sixty updates', () => {
    // Given a mocked clock, When sixty updates of 1/60 s run from x 0 toward 300,
    // feeding each returned x into the next update, Then x is 60 within 6 decimals.
    let x = 0;
    for (let i = 0; i < 60; i++) x = stepBoyWalkX(x, 300, 1 / 60);
    expect(x).toBeCloseTo(60, 6);
  });

  it('never overshoots the target', () => {
    // Given the boy at x 290 walking to x 300 with a full second elapsed,
    // When the step runs, Then x is clamped to 300 and not more.
    expect(stepBoyWalkX(290, 300, 1)).toBe(300);
  });
});

// Scene-level walk: startBoyWalk and the per-frame mover boyWalkUpdate, driven by a fake clock and a fake boy adapter.
// No Phaser runtime and no real timers: the test advances time by passing elapsed milliseconds to the mover.
describe('boyWalkMover (scene): mocked-clock walk moves the boy 60 px per second', () => {
  // Fake clock: advance(ms) sets the elapsed milliseconds the next mover update receives.
  function fakeClock() {
    return {
      elapsed: 0,
      advance(ms: number): number {
        this.elapsed = ms;
        return ms;
      },
    };
  }

  // Fake boy adapter: x is a getter/setter that records every write with the facing and the active writer at that moment.
  // The walkTo stub only stores the arrival callback, so the walk moves only through the mover.
  function fakeBoy(init: { x: number }) {
    let x = init.x;
    let facing = undefined as unknown as 'left' | 'right';
    let writer = 'none';
    const writes: Array<{ x: number; facing: string | undefined; source: string }> = [];
    return {
      writes,
      setWriter(next: string): void {
        writer = next;
      },
      get facing(): 'left' | 'right' {
        return facing;
      },
      set facing(value: 'left' | 'right') {
        facing = value;
      },
      get x(): number {
        return x;
      },
      set x(value: number) {
        writes.push({ x: value, facing, source: writer });
        x = value;
      },
      walkTo: vi.fn((_toX: number, _onArrive: () => void) => {}),
    };
  }

  // A fake target object: startBoyWalk reads only spec position through walkTargetX.
  function fakeTarget(x: number) {
    return { spec: { id: 'fake-object', position: { x, y: 0 } } } as unknown as Parameters<typeof startBoyWalk>[1];
  }

  // Runs one mover update and labels its x writes as coming from the mover.
  function runMover(scene: BoyWalkScene, boy: ReturnType<typeof fakeBoy>, elapsedMs: number): void {
    boy.setWriter('mover');
    try {
      boyWalkUpdate(scene, elapsedMs);
    } finally {
      boy.setWriter('none');
    }
  }

  it('moves_60px_per_second: boy.x is 60 after one second from x 0 toward x 300, with facing right before the first x change', () => {
    // Given the boy at x 0 with no facing, and a walk started toward target x 300,
    // When the clock advances one second and the mover updates with that elapsed time,
    // Then boy.x is 60 and the facing was 'right' at the moment of the first x write.
    const clock = fakeClock();
    const boy = fakeBoy({ x: 0 });
    const scene: BoyWalkScene = { boy, session: { seq: 0 } };
    startBoyWalk(scene, fakeTarget(300), () => {});
    setPendingWalkX(scene, 300);

    runMover(scene, boy, clock.advance(1000));

    expect(boy.x).toBe(60);
    expect(boy.writes.length).toBeGreaterThan(0);
    expect(boy.writes[0].facing).toBe('right');
    expect(boy.writes[0].x).toBe(60);
    clearPendingWalk(scene);
  });

  it('only_mover_writes_x: every boy.x write during a walk to completion comes from the mover, and WALK_SPEED is 60', () => {
    // Given a walk from x 0 toward target x 300 driven only by the mover,
    // When the walk runs to completion on one-second ticks,
    // Then every x write is attributed to the mover, the boy reaches 300, and WALK_SPEED is 60.
    const clock = fakeClock();
    const boy = fakeBoy({ x: 0 });
    const scene: BoyWalkScene = { boy, session: { seq: 0 } };
    startBoyWalk(scene, fakeTarget(300), () => {});
    setPendingWalkX(scene, 300);

    for (let i = 0; i < 10 && boy.x !== 300; i++) {
      runMover(scene, boy, clock.advance(1000));
    }

    expect(boy.x).toBe(300);
    expect(boy.writes.length).toBeGreaterThan(0);
    expect(boy.writes.every((w) => w.source === 'mover')).toBe(true);
    expect(WALK_SPEED).toBe(60);
    clearPendingWalk(scene);
  });
});
