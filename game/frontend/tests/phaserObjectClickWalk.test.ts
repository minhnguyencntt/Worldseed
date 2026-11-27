import { beforeEach, describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import type { CharacterSpec } from '@game/content/schema';
import { walkTargetX } from '@game/engine/walkTarget';
import { BootScene } from '../src/phaser/BootScene';
import type { Characters } from '../src/phaser/characters';
import { performObjectAction } from '../src/runtime/objectActions';

// The boy walk controller is replaced so the test decides when the boy has arrived.
const walk = vi.hoisted(() => ({
  setTarget: vi.fn(),
  update: vi.fn(),
}));

vi.mock('../src/phaser/boyWalkController', () => ({
  createBoyWalkController: () => walk,
}));

// performObjectAction is an external runtime dependency (game state and Phaser events): it is replaced by a spy.
vi.mock('../src/runtime/objectActions', () => ({
  performObjectAction: vi.fn(() => []),
}));

// Phaser is a browser canvas runtime, so it is replaced with a minimal fake: scene, scenes and animation constants.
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

// The room content is replaced with one object: 'bed' at x 120, whose first action is 'inspect'.
vi.mock('../src/runtime/content', () => ({
  world: {},
  scene: {
    characters: [],
    objects: [
      {
        id: 'bed',
        name: 'Bed',
        description: 'A narrow bed.',
        position: { x: 120, y: 140 },
        actions: [{ id: 'inspect', label: 'Inspect' }],
      },
    ],
  },
  manifest: { assets: [] },
  sceneSpec: {},
}));

const BOUNDS = { x: 100, y: 100, width: 40, height: 40 } as const;

const bedObject = {
  id: 'bed',
  name: 'Bed',
  description: 'A narrow bed.',
  position: { x: 120, y: 140 },
  actions: [{ id: 'inspect', label: 'Inspect' }],
} as const;

// Internal fields BootScene uses for a click-to-walk; set through the same driver the input layer calls.
interface BootSceneInternals {
  characters: Partial<Characters> | null;
  walkDriver: {
    select: (id: string, bounds: typeof BOUNDS) => void;
    setTarget: (x: number) => void;
    start: () => void;
  };
}

// Builds a BootScene with a fake Characters whose walkTo is a spy that stores its onArrive argument.
function clickBedToWalk(): { boot: BootScene; walkTo: ReturnType<typeof vi.fn> } {
  const boot = new BootScene();
  const internals = boot as unknown as BootSceneInternals;
  const walkTo = vi.fn();
  internals.characters = {
    sprites: [],
    play: vi.fn(),
    interactThenIdle: vi.fn(),
    walkTo: walkTo as unknown as Characters['walkTo'],
    dispose: vi.fn(),
  };
  // Clicking 'bed' selects it, sets the walk target to its walkTargetX and starts the walk.
  internals.walkDriver.select('bed', BOUNDS);
  internals.walkDriver.setTarget(walkTargetX(bedObject as never));
  internals.walkDriver.start();
  return { boot, walkTo };
}

describe('objectClick walks the boy, then runs the action on arrival', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    walk.update.mockReturnValue({ x: 0, arrivedId: null });
  });

  it('walks to walkTargetX without running the action before arrival', () => {
    // Given an objectClick on 'bed', whose walkTargetX is 120
    expect(walkTargetX(bedObject as never)).toBe(120);
    // When the click starts the boy's walk
    const { walkTo } = clickBedToWalk();
    // Then walkTo is called with 120 for the walk and the action has not run yet
    expect(walkTo, 'walkTo call').toHaveBeenCalledWith(120, expect.any(Function));
    expect(performObjectAction).not.toHaveBeenCalled();
  });

  it('runs the action once on arrival', () => {
    // Given a walk to 'bed' has started and the action has not run
    const { boot } = clickBedToWalk();
    expect(performObjectAction).not.toHaveBeenCalled();
    // When the walk reports arrival at 'bed'
    walk.update.mockReturnValue({ x: 120, arrivedId: 'bed' });
    boot.update(0, 16);
    // Then performObjectAction runs exactly once with 'bed' and its first action id
    expect(performObjectAction).toHaveBeenCalledTimes(1);
    expect(performObjectAction).toHaveBeenCalledWith('bed', 'inspect');
  });
});
