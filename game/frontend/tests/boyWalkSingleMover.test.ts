import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import {
  ARRIVAL_PX,
  advanceBoyWalk,
  cancelBoyWalk,
  playArrivalInteract,
  startBoyWalk,
  WALK_SPEED_PX_PER_S,
  type BoyWalkScene,
} from '../src/phaser/boyWalk';
import type { Characters } from '../src/phaser/characters';
import { performObjectAction } from '../src/runtime/objectActions';

// Phaser is mocked: boyWalk.ts only reaches the engine through its sprite helpers, so the mock keeps that import inert.
vi.mock('phaser', () => ({ default: { Scene: class {} } }));
// performObjectAction is the action runner (a collaborator), so it is a spy and the real walk runs against it.
vi.mock('../src/runtime/objectActions', () => ({ performObjectAction: vi.fn() }));

const TICK_MS = 16;
const MAX_TICKS = 1000;
const FRONTEND_ROOT = resolve(__dirname, '..');
const SRC_DIR = join(FRONTEND_ROOT, 'src');

beforeEach(() => {
  vi.clearAllMocks();
});

// Fake clock: time only moves when the test ticks it, in 16 ms steps.
function fakeClock() {
  let nowMs = 0;
  return {
    now: () => nowMs,
    tick(): number {
      nowMs += TICK_MS;
      return nowMs;
    },
  };
}

// Fake boy: x is a recorded setter, so every write is captured with whether the boyWalk update was running.
interface XWrite { value: number; inBoyWalkUpdate: boolean }

function fakeBoy(startX: number) {
  let x = startX;
  const xWrites: XWrite[] = [];
  const plays: string[] = [];
  const flips: boolean[] = [];
  const boy = {
    get x(): number { return x; },
    set x(value: number) {
      xWrites.push({ value, inBoyWalkUpdate: updateRunning });
      x = value;
    },
    y: 0,
    facing: 'right' as 'left' | 'right',
    play(clip: string) { plays.push(clip); },
    setFlipX(flipped: boolean) { flips.push(flipped); },
    // startBoyWalk hands the walk to the boy; the fake clock decides arrival through advanceBoyWalk, so this stores nothing.
    walkTo(_toX: number, _onArrive: () => void): void {},
  };
  return { boy, xWrites, plays, flips };
}

// True only while the test drives the boyWalk update, so a boy.x write from anywhere else is visible in the record.
let updateRunning = false;

// Builds the fake scene: a boy, a character layer that forwards play to the boy, and a walk session.
function fakeScene(startX: number) {
  const fake = fakeBoy(startX);
  const scene = {
    boy: fake.boy,
    characters: { play: (_target: string, name: string) => fake.boy.play(name) },
    session: { seq: 0 },
  };
  return { scene: scene as unknown as BoyWalkScene, ...fake };
}

// A scene object whose walk target is x, with one action so the arrival action has a known id.
function sceneObjectAt(id: string, x: number) {
  return { spec: { id, position: { x, y: 0 }, actions: [{ id: 'inspect' }] } } as unknown as Parameters<typeof startBoyWalk>[1];
}

// Runs one boyWalk update tick: the only code path under test that may move the boy.
function tickBoyWalk(scene: BoyWalkScene, clock: ReturnType<typeof fakeClock>): void {
  clock.tick();
  updateRunning = true;
  try {
    advanceBoyWalk(scene, TICK_MS / 1000);
  } finally {
    updateRunning = false;
  }
}

// Given a boy at x 0 and a clicked object at x 100,
// When startBoyWalk starts the walk and the fake clock advances in 16 ms ticks until arrival,
// Then boy.x changes only inside the boyWalk update, and the arrival action and onArrive run once.
describe('single mover: startBoyWalk moves the boy only through the boyWalk update', () => {
  it('boy.x is written only inside advanceBoyWalk while a walk runs to arrival', () => {
    const { scene, boy, xWrites } = fakeScene(0);
    const clock = fakeClock();
    const onArrive = vi.fn();

    startBoyWalk(scene, sceneObjectAt('desk', 100), onArrive);
    // The start itself moves nothing.
    expect(xWrites).toEqual([]);
    expect(boy.x).toBe(0);

    let ticks = 0;
    while (onArrive.mock.calls.length === 0 && ticks < MAX_TICKS) {
      tickBoyWalk(scene, clock);
      ticks += 1;
    }

    expect(onArrive).toHaveBeenCalledTimes(1);
    expect(performObjectAction).toHaveBeenCalledTimes(1);
    expect(performObjectAction).toHaveBeenCalledWith('desk', 'inspect');
    expect(boy.x).toBeGreaterThan(0);
    expect(xWrites.length).toBeGreaterThan(0);
    // Every boy.x write happened inside the boyWalk update.
    expect(xWrites.every((w) => w.inBoyWalkUpdate)).toBe(true);
    // Movement is at most 60 px/s on 16 ms ticks, so the walk takes several ticks.
    expect(ticks).toBeGreaterThan(1);
  });

  it('only_start_boy_walk_moves_boy: the boy advances 60 px per second and every boy.x write happens inside advanceBoyWalk', () => {
    const { scene, boy, xWrites } = fakeScene(0);
    const onArrive = vi.fn();

    expect(WALK_SPEED_PX_PER_S).toBe(60);
    startBoyWalk(scene, sceneObjectAt('desk', 120), onArrive);
    // One simulated second: 60 ticks of 1/60 s, all driven through the boyWalk update.
    updateRunning = true;
    try {
      for (let i = 0; i < 60; i++) advanceBoyWalk(scene, 1 / 60);
    } finally {
      updateRunning = false;
    }

    expect(boy.x).toBeCloseTo(60, 6);
    expect(onArrive).not.toHaveBeenCalled();
    expect(xWrites.length).toBeGreaterThan(0);
    expect(xWrites.every((w) => w.inBoyWalkUpdate)).toBe(true);
  });

  it('stops_within_arrival_px: the boy stops within ARRIVAL_PX of the target and onArrive runs exactly once', () => {
    const { scene, boy } = fakeScene(0);
    const clock = fakeClock();
    const onArrive = vi.fn();

    expect(ARRIVAL_PX).toBe(4);
    startBoyWalk(scene, sceneObjectAt('desk', 120), onArrive);
    let ticks = 0;
    while (onArrive.mock.calls.length === 0 && ticks < MAX_TICKS) {
      tickBoyWalk(scene, clock);
      ticks += 1;
    }

    expect(Math.abs(boy.x - 120)).toBeLessThanOrEqual(4);
    expect(onArrive).toHaveBeenCalledTimes(1);
  });

  it('retarget_never_calls_earlier_onArrive: a second startBoyWalk drops the desk onArrive, and the bed onArrive runs once', () => {
    const { scene, boy } = fakeScene(0);
    const clock = fakeClock();
    const deskArrive = vi.fn();
    const bedArrive = vi.fn();

    startBoyWalk(scene, sceneObjectAt('desk', 120), deskArrive);
    startBoyWalk(scene, sceneObjectAt('bed', 40), bedArrive);
    let ticks = 0;
    while (bedArrive.mock.calls.length === 0 && ticks < MAX_TICKS) {
      tickBoyWalk(scene, clock);
      ticks += 1;
    }

    expect(deskArrive).toHaveBeenCalledTimes(0);
    expect(bedArrive).toHaveBeenCalledTimes(1);
    expect(performObjectAction).toHaveBeenCalledTimes(1);
    expect(performObjectAction).toHaveBeenCalledWith('bed', 'inspect');
    expect(Math.abs(boy.x - 40)).toBeLessThanOrEqual(4);
  });

  it('walk_clip_before_first_step: walk-left is played for a left target and walk-right for a right target, both before the first boy.x write', () => {
    // Shared log: a clip play and a boy.x write land in one ordered list, so the order between them is visible.
    const runStart = (startX: number, targetX: number): string[] => {
      const log: string[] = [];
      let x = startX;
      const boy = {
        get x(): number { return x; },
        set x(value: number) { log.push('x'); x = value; },
        y: 0,
        facing: 'right' as 'left' | 'right',
        play(clip: string) { log.push(`play:${clip}`); },
        walkTo(_toX: number, _onArrive: () => void): void {},
      };
      const scene = {
        boy,
        characters: { play: (_target: string, name: string) => boy.play(name) },
        session: { seq: 0 },
      } as unknown as BoyWalkScene;
      startBoyWalk(scene, sceneObjectAt('target', targetX), vi.fn());
      advanceBoyWalk(scene, TICK_MS / 1000);
      return log;
    };

    const leftLog = runStart(50, 20);
    expect(leftLog[0]).toBe('play:walk-left');
    expect(leftLog.indexOf('play:walk-left')).toBeLessThan(leftLog.indexOf('x'));

    const rightLog = runStart(0, 100);
    expect(rightLog[0]).toBe('play:walk-right');
    expect(rightLog.indexOf('play:walk-right')).toBeLessThan(rightLog.indexOf('x'));
  });

  it('arrival_action_once_then_interact_then_idle: the arrival action runs once, then interact plays, then idle', () => {
    const log: string[] = [];
    vi.mocked(performObjectAction).mockImplementation(() => { log.push('action'); });
    try {
      let x = 0;
      const boy = {
        get x(): number { return x; },
        set x(value: number) { x = value; },
        y: 0,
        facing: 'right' as 'left' | 'right',
        walkTo(_toX: number, _onArrive: () => void): void {},
      };
      // Fake sprite layer: interact completes at once, so the older play chain in playArrivalInteract reaches idle.
      const characters = {
        play: (_target: string, name: string, onComplete?: () => void) => {
          log.push(`play:${name}`);
          if (name === 'interact') onComplete?.();
        },
      };
      const scene = { boy, characters, session: { seq: 0 } } as unknown as BoyWalkScene;
      const clock = fakeClock();
      const onArrive = vi.fn(() => playArrivalInteract(characters as unknown as Characters));

      startBoyWalk(scene, sceneObjectAt('desk', 60), onArrive);
      let ticks = 0;
      while (onArrive.mock.calls.length === 0 && ticks < MAX_TICKS) {
        clock.tick();
        advanceBoyWalk(scene, TICK_MS / 1000);
        ticks += 1;
      }

      const actionCount = log.filter((entry) => entry === 'action').length;
      expect(actionCount).toBe(1);
      expect(onArrive).toHaveBeenCalledTimes(1);
      // The action comes first, then the interact clip, then idle.
      expect(log.slice(log.indexOf('action'))).toEqual(['action', 'play:interact', 'play:idle']);
    } finally {
      vi.mocked(performObjectAction).mockReset();
    }
  });

  it('cancelBoyWalk does not write boy.x itself', () => {
    const { scene, boy, xWrites } = fakeScene(0);
    const clock = fakeClock();

    startBoyWalk(scene, sceneObjectAt('desk', 100), vi.fn());
    tickBoyWalk(scene, clock);
    const xBeforeCancel = boy.x;
    const writesBeforeCancel = xWrites.length;

    cancelBoyWalk(scene.session);

    expect(boy.x).toBe(xBeforeCancel);
    expect(xWrites.length).toBe(writesBeforeCancel);
  });
});

// Given the single mover rule, When every frontend source file is scanned for boy.x assignments,
// Then only boyWalk.ts assigns boy.x.
describe('boy.x writers in frontend source', () => {
  it('only boyWalk.ts assigns boy.x', () => {
    const writer = /boy\.x\s*=/;
    const writers = sourceFiles(SRC_DIR)
      .filter((file) => writer.test(readFileSync(file, 'utf8')))
      .map((file) => relative(SRC_DIR, file).split('\\').join('/'));
    expect(writers).toEqual(['phaser/boyWalk.ts']);
  });
});

// Walks a directory tree and returns every .ts or .tsx file path.
function sourceFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...sourceFiles(path));
    else if (/\.(ts|tsx)$/.test(entry.name)) found.push(path);
  }
  return found;
}
