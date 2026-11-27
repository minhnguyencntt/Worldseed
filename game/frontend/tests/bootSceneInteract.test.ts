import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BootScene } from '../src/phaser/BootScene';
import type { SceneObject } from '@game/entities/SceneObject';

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
function startBoyWalkToBed(): { boot: BootScene; play: ReturnType<typeof vi.fn>; internals: BootSceneInternals } {
  const boot = new BootScene();
  const internals = boot as unknown as BootSceneInternals;
  const play = vi.fn();
  internals.characters = { play, walkTo: vi.fn(), sprites: [], dispose: vi.fn() };
  const bed = { spec: { id: 'bed', position: { x: 150 } } } as unknown as SceneObject;
  internals.walkDriver.select('bed', BOUNDS);
  internals.walkDriver.setTarget(150);
  internals.walkDriver.start(bed, () => internals.walkDriver.arrive(bed));
  return { boot, play, internals };
}

// The boy's walk ends when the characters' walkTo calls back: this fires that callback, as the tween's complete does.
function arriveAtBed(internals: BootSceneInternals): void {
  const onArrive = internals.characters!.walkTo.mock.calls[0]![1] as () => void;
  onArrive();
}

const interactCalls = (play: ReturnType<typeof vi.fn>): unknown[][] =>
  play.mock.calls.filter((c: unknown[]) => c[1] === 'interact');

describe('BootScene boy interact after arrival', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('before arrival: does not play interact for the boy', () => {
    // Given a boy walk to the clicked object has started and the boy has not arrived
    const { play, internals } = startBoyWalkToBed();
    // Then the walk was handed to the characters' walkTo with target x 150
    expect(internals.characters!.walkTo).toHaveBeenCalledWith(150, expect.any(Function));
    // And play was never called with 'interact'
    expect(interactCalls(play)).toHaveLength(0);
    expect(play).not.toHaveBeenCalledWith('boy', 'interact', expect.any(Function));
  });

  it('after arrival: plays interact for the boy and returns to idle when interact completes', () => {
    // Given a boy walk to the clicked object has started
    const { play, internals } = startBoyWalkToBed();
    // When the boy arrives at the target
    arriveAtBed(internals);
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
