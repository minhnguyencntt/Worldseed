import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BootScene } from '../src/phaser/BootScene';
import * as boyWalk from '../src/phaser/boyWalk';
import type { SceneObject } from '@game/entities/SceneObject';

// startBoyWalk is spied on and keeps its real behaviour, so the walk still reaches the characters' walkTo.
vi.mock('../src/phaser/boyWalk', async (importOriginal) => {
  const original = await importOriginal<typeof import('../src/phaser/boyWalk')>();
  return { ...original, startBoyWalk: vi.fn(original.startBoyWalk) };
});

// performObjectAction is an external runtime dependency: it is replaced so only the call order is observed.
vi.mock('../src/runtime/objectActions', () => ({
  performObjectAction: vi.fn(() => []),
}));

// Phaser is a browser canvas runtime, so it is replaced with a minimal fake scene.
vi.mock('phaser', () => ({
  default: {
    Scene: class {
      events = { once: vi.fn() };
      tweens = { killAll: vi.fn() };
    },
    Scenes: { Events: { SHUTDOWN: 'shutdown' } },
    Animations: { Events: { ANIMATION_COMPLETE: 'animationcomplete' } },
  },
}));

// Content is replaced with empty data; the test drives BootScene's walk and arrival path directly.
vi.mock('../src/runtime/content', () => ({
  world: {},
  scene: {},
  manifest: { assets: [] },
  sceneSpec: {},
}));

const BOUNDS = { x: 100, y: 100, width: 40, height: 40 } as const;

// Internal fields BootScene uses for a walk; set through the same driver the input layer calls.
interface BootSceneInternals {
  characters: { play: ReturnType<typeof vi.fn>; walkTo: ReturnType<typeof vi.fn>; sprites: unknown[]; dispose: () => void } | null;
  walkDriver: {
    select: (id: string, bounds: typeof BOUNDS) => void;
    setTarget: (x: number) => void;
    start: (target: SceneObject, onArrive: () => void) => void;
    arrive: (target: SceneObject) => void;
  };
}

// Builds a BootScene whose characters are a mocked object with play and walkTo spies, and starts a boy walk to object 'bed'.
// The walk driver takes the clicked SceneObject and an arrival callback, as input.ts calls it.
function startBoyWalkToBed(): { boot: BootScene; play: ReturnType<typeof vi.fn>; internals: BootSceneInternals; bed: SceneObject } {
  const boot = new BootScene();
  const internals = boot as unknown as BootSceneInternals;
  const play = vi.fn();
  internals.characters = { play, walkTo: vi.fn(), sprites: [], dispose: vi.fn() };
  const bed = { spec: { id: 'bed', position: { x: 150 } } } as unknown as SceneObject;
  internals.walkDriver.select('bed', BOUNDS);
  internals.walkDriver.setTarget(150);
  internals.walkDriver.start(bed, () => internals.walkDriver.arrive(bed));
  return { boot, play, internals, bed };
}

// The boy's walk ends when startBoyWalk's arrival callback fires: this fires the callback the spy received.
function arriveAtBed(): void {
  const onArrive = vi.mocked(boyWalk.startBoyWalk).mock.calls.at(-1)![2] as () => void;
  onArrive();
}

const interactCalls = (play: ReturnType<typeof vi.fn>): unknown[][] =>
  play.mock.calls.filter((c: unknown[]) => c[1] === 'interact');

describe('BootScene boy interact after arrival', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('interact_after_start_boy_walk: before arrival, startBoyWalk is called for the object and interact does not play', () => {
    // Given a boy walk to the clicked object has started and the boy has not arrived
    const { boot, play, bed } = startBoyWalkToBed();
    // Then startBoyWalk was called once with the scene, the clicked object (whose walk x is 150) and an arrival callback
    expect(boyWalk.startBoyWalk).toHaveBeenCalledTimes(1);
    expect(boyWalk.startBoyWalk).toHaveBeenCalledWith(boot, bed, expect.any(Function));
    // And play was never called with 'interact'
    expect(interactCalls(play)).toHaveLength(0);
    expect(play).not.toHaveBeenCalledWith('boy', 'interact', expect.any(Function));
  });

  it('after arrival: plays interact for the boy and returns to idle when interact completes', () => {
    // Given a boy walk to the clicked object has started
    const { play } = startBoyWalkToBed();
    // When the boy arrives at the target
    arriveAtBed();
    // Then play is called with 'interact' for the boy, carrying a completion callback
    expect(play).toHaveBeenCalledWith('boy', 'interact', expect.any(Function));
    expect(interactCalls(play)).toHaveLength(1);
    // And idle is not yet played
    expect(play).not.toHaveBeenCalledWith('boy', 'idle');
    // When the captured completion callback is invoked (the interact animation finished)
    const completion = interactCalls(play)[0]![2] as () => void;
    completion();
    // Then play is called with 'idle' for the boy
    expect(play).toHaveBeenCalledWith('boy', 'idle');
  });
});
