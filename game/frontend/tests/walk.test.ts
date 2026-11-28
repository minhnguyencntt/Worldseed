import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoyWalkDeps, BoyWalkScene } from '../src/phaser/boyWalk';

// Phaser is replaced at the module boundary: boyWalk.ts only needs it as a type.
vi.mock('phaser', () => ({ default: { Scene: class {} } }));

// The sound player is the external audio dependency: mocked so the test only observes which step id it is asked to play.
vi.mock('../src/runtime/sfx', () => ({ play: vi.fn() }));

// performObjectAction is the external action dispatcher: mocked so arrival runs without touching the game.
vi.mock('../src/runtime/objectActions', () => ({ performObjectAction: vi.fn() }));

import { play } from '../src/runtime/sfx';
import { useUiStore } from '../src/store/uiStore';
import { advanceBoyWalk, cancelBoyWalk, createBoyWalkSession, startBoyWalk } from '../src/phaser/boyWalk';

// Unit test for UNIT-800 (REQ-390): the real walk path plays step-a and step-b alternately and stops on arrival or cancel.
// Fake timers drive the walk clock; the walk is the real boyWalk.ts module and only its external dependencies are mocked.
const TICK_MS = 100; // one fake clock tick = 0.1 s = 6 px at WALK_SPEED_PX_PER_S (60 px/s)
const TICK_S = TICK_MS / 1000;

// A fake scene: a boy at x 0 whose walkTo is a spy, and a real walk session.
function fakeScene() {
  const boy: BoyWalkDeps & { x: number } = { x: 0, facing: 'right', walkTo: vi.fn() };
  const scene = { boy, session: createBoyWalkSession(), characters: null } as unknown as BoyWalkScene;
  return { scene };
}

// Drives advanceBoyWalk once per fake tick for the given number of fake milliseconds.
function runFor(scene: BoyWalkScene, ms: number): void {
  const handle = setInterval(() => advanceBoyWalk(scene, TICK_S), TICK_MS);
  vi.advanceTimersByTime(ms);
  clearInterval(handle);
}

function playedIds(): string[] {
  return vi.mocked(play).mock.calls.map(([id]) => id as string);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  useUiStore.setState({ soundEnabled: true });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('walk step sounds: the real walk path', () => {
  it('plays step-a, step-b, step-a in order while the boy walks three steps', () => {
    // Given the boy at x 0 walking to x 1000 on the real walk path with sound on,
    // When the fake clock runs 1500 ms (15 ticks of 6 px, which covers 90 px and three 28 px steps),
    // Then play is called exactly three times with step-a, step-b, step-a.
    const { scene } = fakeScene();
    startBoyWalk(scene, 1000, () => {});
    runFor(scene, 1500);
    expect(playedIds()).toEqual(['step-a', 'step-b', 'step-a']);
  });

  it('plays no step sound after the boy arrives and stays silent while time keeps passing', () => {
    // Given the boy walking to x 40 with sound on,
    // When the fake clock runs until the arrival callback fires, and then runs 3000 ms more,
    // Then the arrival callback fired once, and no step sound plays after the arrival.
    const { scene } = fakeScene();
    const onArrive = vi.fn();
    startBoyWalk(scene, 40, onArrive);
    runFor(scene, 1000);
    expect(onArrive).toHaveBeenCalledTimes(1);
    const countAtArrival = playedIds().length;
    runFor(scene, 3000);
    expect(playedIds()).toHaveLength(countAtArrival);
    expect(onArrive).toHaveBeenCalledTimes(1);
  });

  it('plays no step sound after cancelBoyWalk, even with the walk still pending', () => {
    // Given the boy walking to x 1000 and three step sounds already played,
    // When cancelBoyWalk runs and the fake clock then runs 5000 ms,
    // Then the play calls stay at the three already made: no further step sound plays.
    const { scene } = fakeScene();
    startBoyWalk(scene, 1000, () => {});
    runFor(scene, 1500);
    expect(playedIds()).toHaveLength(3);
    cancelBoyWalk(scene.session);
    runFor(scene, 5000);
    expect(playedIds()).toEqual(['step-a', 'step-b', 'step-a']);
  });
});
