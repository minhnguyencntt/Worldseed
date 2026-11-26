import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SceneObject } from '@game/entities/SceneObject';
import { createInputLayer, type InputPlugin } from '../src/phaser/input';
import { phaserToReact, type ObjectBounds } from '../src/phaser/events';

// Fake scene object: reports a fixed world-space rectangle from getBounds and captures the
// hover and interact callbacks that the input layer registers. No Phaser runtime is started.
interface FakeSceneObject {
  spec: { id: string; position: { x: number; y: number } };
  isFocused: boolean;
  focus: () => void;
  blur: () => void;
  getBounds: () => ObjectBounds;
  handleKey: () => void;
  onInteract: ReturnType<typeof vi.fn>;
  onHoverChange: ReturnType<typeof vi.fn>;
  interactCallback?: (e: { objectId: string; actions: unknown[] }) => void;
  hoverCallback?: (e: { objectId: string; over: boolean }) => void;
}

function fakeSceneObject(id: string, world: ObjectBounds): FakeSceneObject {
  const obj: FakeSceneObject = {
    // position is the SceneObject spec contract; input.ts reads spec.position.x on click.
    spec: { id, position: { x: world.x, y: world.y } },
    isFocused: false,
    focus: () => {
      obj.isFocused = true;
    },
    blur: () => {
      obj.isFocused = false;
    },
    getBounds: () => ({ ...world }),
    handleKey: () => {},
    onInteract: vi.fn((cb: NonNullable<FakeSceneObject['interactCallback']>) => {
      obj.interactCallback = cb;
    }),
    onHoverChange: vi.fn((cb: NonNullable<FakeSceneObject['hoverCallback']>) => {
      obj.hoverCallback = cb;
    }),
  };
  return obj;
}

// Main camera: scrolled by (0, 0) at zoom 1, so canvas bounds equal world bounds.
const CAMERA = { scrollX: 0, scrollY: 0, zoom: 1 };
const WORLD_BOUNDS: ObjectBounds = { x: 100, y: 200, width: 50, height: 40 };

describe('input layer delivers canvas bounds with each hover and click', () => {
  let obj: FakeSceneObject;
  let keyboard: { on: ReturnType<typeof vi.fn>; off: ReturnType<typeof vi.fn> };
  let input: InputPlugin;
  let hoverHandler: ReturnType<typeof vi.fn>;
  let clickHandler: ReturnType<typeof vi.fn>;
  let unsubscribeHover: () => void;
  let unsubscribeClick: () => void;

  beforeEach(() => {
    obj = fakeSceneObject('desk', WORLD_BOUNDS);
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

  it('Given an object at world bounds 100,200 50x40, When the pointer moves over it, Then objectHover carries its id and those canvas bounds', () => {
    createInputLayer(input, [obj as unknown as SceneObject], CAMERA);

    obj.hoverCallback?.({ objectId: 'desk', over: true });

    expect(hoverHandler).toHaveBeenCalledTimes(1);
    expect(hoverHandler).toHaveBeenLastCalledWith({ id: 'desk', bounds: { x: 100, y: 200, width: 50, height: 40 } });
  });

  it('Given the same object, When it is clicked, Then the walk is told its id and those canvas bounds for objectClick on arrival', () => {
    const walk = { select: vi.fn(), setTarget: vi.fn(), start: vi.fn() };
    createInputLayer(input, [obj as unknown as SceneObject], CAMERA, walk);

    obj.interactCallback?.({ objectId: 'desk', actions: [] });

    expect(walk.select).toHaveBeenCalledTimes(1);
    expect(walk.select).toHaveBeenLastCalledWith('desk', { x: 100, y: 200, width: 50, height: 40 });
  });

  it('Given the pointer was over the object, When it leaves, Then objectHover carries a null id and null bounds', () => {
    createInputLayer(input, [obj as unknown as SceneObject], CAMERA);

    obj.hoverCallback?.({ objectId: 'desk', over: true });
    obj.hoverCallback?.({ objectId: 'desk', over: false });

    expect(hoverHandler).toHaveBeenCalledTimes(2);
    expect(hoverHandler).toHaveBeenLastCalledWith({ id: null, bounds: null });
  });
});
