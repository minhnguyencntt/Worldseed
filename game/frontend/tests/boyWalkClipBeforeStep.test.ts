import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SceneObject } from '@game/entities/SceneObject';
import {
  startBoyWalk,
  type BoyWalkDeps,
  type BoyWalkScene,
  type WalkFacing,
} from '../src/phaser/boyWalk';
import type { Characters } from '../src/phaser/characters';

// Phaser is mocked: boyWalk.ts only type-imports it at this level, so the mock keeps any runtime import inert.
vi.mock('phaser', () => ({ default: { Scene: class {} } }));

// One recorded event: a clip request, or the boy's x at the moment he is moved.
interface ClipCall { clip: string; x: number }

// A fake boy scene: walkTo is a spy that records the first x change (the tween's move) and does not call back,
// x is read and written locally, and the events log records every play() and x change in order.
// The fake Characters is attached as the scene's character layer, the way BootScene keeps it; its play() records the clip and the boy's x at that moment.
function makeFakeScene(startX: number, facing: WalkFacing = 'right') {
  let x = startX;
  let currentFacing: WalkFacing = facing;
  const events: Array<ClipCall | { move: number }> = [];
  const walkTo = vi.fn((toX: number, _onArrive: () => void) => {
    events.push({ move: toX });
    x = toX;
  });
  const boy: BoyWalkDeps = {
    get x() {
      return x;
    },
    set x(value: number) {
      events.push({ move: value });
      x = value;
    },
    get facing() {
      return currentFacing;
    },
    set facing(value: WalkFacing) {
      currentFacing = value;
    },
    walkTo,
  };
  const characters = {
    play: vi.fn((_target: string, name: string, _onComplete?: () => void) => {
      events.push({ clip: name, x });
    }),
  } as unknown as Characters;
  const scene = { boy, session: { seq: 0 }, characters } as unknown as BoyWalkScene;
  const clips = (): ClipCall[] => events.filter((e): e is ClipCall => 'clip' in e);
  return { scene, events, clips, walkTo, read: () => x };
}

// A scene object stub whose walk target is the given x; walkTargetX reads spec.position.x.
function targetAt(x: number): SceneObject {
  return { spec: { id: 'bed', position: { x } } } as unknown as SceneObject;
}

describe('boyWalkClipBeforeStep: the walk clip is played before the first x change', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('plays walk-left before the first step when the target is left of the boy', () => {
    // Given the boy at x 100 and a target at x 40 to his left,
    // When the walk starts,
    // Then walk-left is the first recorded event, played while the boy is still at x 100, and the move follows it.
    const fake = makeFakeScene(100);

    startBoyWalk(fake.scene, targetAt(40), () => undefined);

    expect(fake.events[0]).toEqual({ clip: 'walk-left', x: 100 });
    expect(fake.clips()[0]).toEqual({ clip: 'walk-left', x: 100 });
    expect(fake.events.findIndex((e) => 'move' in e)).toBeGreaterThan(0);
  });

  it('plays walk-right before the first step when the target is right of the boy', () => {
    // Given the boy at x 100 and a target at x 300 to his right,
    // When the walk starts,
    // Then walk-right is the first recorded event, played while the boy is still at x 100, and the move follows it.
    const fake = makeFakeScene(100);

    startBoyWalk(fake.scene, targetAt(300), () => undefined);

    expect(fake.events[0]).toEqual({ clip: 'walk-right', x: 100 });
    expect(fake.clips()[0]).toEqual({ clip: 'walk-right', x: 100 });
    expect(fake.events.findIndex((e) => 'move' in e)).toBeGreaterThan(0);
  });

  it('plays walk-right when the walk target is exactly at the boy x', () => {
    // Given the boy at x 100 and an object at x 106, whose side stop (6 px left of it) is x 100, the boy's own x,
    // When the walk starts,
    // Then walk-right is played, since the walk target is not left of the boy.
    const fake = makeFakeScene(100);

    startBoyWalk(fake.scene, targetAt(106), () => undefined);

    expect(fake.clips()[0]).toEqual({ clip: 'walk-right', x: 100 });
  });

  it('does not move the boy before the walk clip is played', () => {
    // Given the boy at x 100 and a target at x 40,
    // When the walk starts,
    // Then the walk clip is requested before the first x change.
    const fake = makeFakeScene(100);

    startBoyWalk(fake.scene, targetAt(40), () => undefined);

    const firstMove = fake.events.findIndex((e) => 'move' in e);
    const firstClip = fake.events.findIndex((e) => 'clip' in e);
    expect(firstClip).toBeGreaterThanOrEqual(0);
    expect(firstMove).toBeGreaterThanOrEqual(0);
    expect(firstClip).toBeLessThan(firstMove);
  });
});
