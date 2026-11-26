import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SceneObject } from '@game/entities/SceneObject';
import { boundsOf, createInputLayer, type InputPlugin } from '../src/phaser/input';
import { phaserToReact } from '../src/phaser/events';

// Fake SceneObject: captures the callbacks input.ts registers and reports a fixed world-space
// rectangle from getBounds, so the test can fire pointer events by hand. No Phaser runtime is started.
interface FakeObject {
  spec: { id: string; position: { x: number; y: number } };
  isVisible: boolean;
  isFocused: boolean;
  focus: () => void;
  blur: () => void;
  getBounds: () => { x: number; y: number; width: number; height: number };
  onInteract: ReturnType<typeof vi.fn>;
  onHoverChange: ReturnType<typeof vi.fn>;
  interactCallback: (e: { objectId: string; actions: unknown[] }) => void;
  hoverCallback: (e: { objectId: string; over: boolean }) => void;
}

function fakeObject(id: string, world: { x: number; y: number; width: number; height: number }): FakeObject {
  const obj: FakeObject = {
    // position is the SceneObject spec contract; input.ts reads spec.position.x on click.
    spec: { id, position: { x: world.x, y: world.y } },
    isVisible: true,
    isFocused: false,
    focus: () => {
      obj.isFocused = true;
    },
    blur: () => {
      obj.isFocused = false;
    },
    getBounds: () => ({ ...world }),
    onInteract: vi.fn((cb: FakeObject['interactCallback']) => {
      obj.interactCallback = cb;
    }),
    onHoverChange: vi.fn((cb: FakeObject['hoverCallback']) => {
      obj.hoverCallback = cb;
    }),
    interactCallback: () => {
      throw new Error('onInteract callback was not registered');
    },
    hoverCallback: () => {
      throw new Error('onHoverChange callback was not registered');
    },
  };
  return obj;
}

const WORLD_BOUNDS = { x: 100, y: 40, width: 64, height: 48 };
const CANVAS_BOUNDS = { x: 90, y: 35, width: 64, height: 48 };
const CAMERA = { scrollX: 10, scrollY: 5 };

describe('boundsOf', () => {
  it('returns canvas bounds with the main camera scroll removed from the world-space rectangle', () => {
    const obj = { getBounds: () => ({ ...WORLD_BOUNDS }) };

    expect(boundsOf(obj, CAMERA)).toEqual(CANVAS_BOUNDS);
  });
});

describe('input layer sends canvas bounds with hover and click', () => {
  let obj: FakeObject;
  let keyboard: { on: ReturnType<typeof vi.fn>; off: ReturnType<typeof vi.fn> };
  let input: InputPlugin;
  let hoverHandler: ReturnType<typeof vi.fn>;
  let clickHandler: ReturnType<typeof vi.fn>;
  let unsubscribeHover: () => void;
  let unsubscribeClick: () => void;

  beforeEach(() => {
    obj = fakeObject('desk', WORLD_BOUNDS);
    keyboard = { on: vi.fn(), off: vi.fn() };
    input = { keyboard };
    hoverHandler = vi.fn();
    clickHandler = vi.fn();
    unsubscribeHover = phaserToReact.on('objectHover', hoverHandler);
    unsubscribeClick = phaserToReact.on('objectClick', clickHandler);
  });

  afterEach(() => {
    unsubscribeHover();
    unsubscribeClick();
  });

  it('objectHover carries the object id and its canvas bounds when the pointer moves over the object', () => {
    createInputLayer(input, [obj] as unknown as SceneObject[], CAMERA);

    obj.hoverCallback({ objectId: 'desk', over: true });

    expect(hoverHandler).toHaveBeenCalledTimes(1);
    expect(hoverHandler).toHaveBeenCalledWith({ id: 'desk', bounds: CANVAS_BOUNDS });
  });

  it('the walk receives the object id and its canvas bounds when the object is clicked, for objectClick on arrival', () => {
    const walk = { select: vi.fn(), setTarget: vi.fn(), start: vi.fn() };
    createInputLayer(input, [obj] as unknown as SceneObject[], CAMERA, walk);

    obj.interactCallback({ objectId: 'desk', actions: [] });

    expect(walk.select).toHaveBeenCalledTimes(1);
    expect(walk.select).toHaveBeenCalledWith('desk', CANVAS_BOUNDS);
  });
});
