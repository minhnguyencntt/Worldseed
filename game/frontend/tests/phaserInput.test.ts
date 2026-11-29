import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SceneObject } from '@game/entities/SceneObject';
import {
  createInputLayer,
  type InputLayer,
  type InputPlugin,
  type ScenePointer,
  type ScenePointerDown,
  type ScenePointerUp,
  type WalkDriver,
} from '../src/phaser/input';
import { GAME_HEIGHT, GAME_WIDTH } from '../src/phaser/config';
import { TAP_THRESHOLD_PX } from '../src/phaser/pointerGuard';
import {
  advanceBoyWalk,
  createBoyWalkSession,
  startBoyWalk,
  type BoyWalkScene,
  type WalkFacing,
} from '../src/phaser/boyWalk';
import { notifySession } from '../src/runtime/sessionAutosave';
import { useSessionStore } from '../src/store/sessionStore';

// The session autosave is mocked at its boundary: the test only checks that the walk end asks for a save.
vi.mock('../src/runtime/sessionAutosave', () => ({ notifySession: vi.fn() }));

// Phaser is an external dependency: stubbed so importing config.ts does not load the real engine in jsdom.
vi.mock('phaser', () => ({ default: {} }));

// The events bus is mocked at its boundary; the floor tap path does not depend on its output.
vi.mock('../src/phaser/events', () => ({
  phaserToReact: { emit: vi.fn(), on: vi.fn(), off: vi.fn(), clear: vi.fn() },
}));

// Fake canvas: the DOM target of every pointer event. It maps client points to game points
// with a rect twice the logical size at the origin, so a client x of 200 is a game x of 100.
const canvas = {
  getBoundingClientRect: () => ({
    left: 0,
    top: 0,
    width: GAME_WIDTH * 2,
    height: GAME_HEIGHT * 2,
    right: GAME_WIDTH * 2,
    bottom: GAME_HEIGHT * 2,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  }),
};

// Fake input plugin: records the pointerdown and pointerup handlers so the test can
// fire them the way Phaser does.
function fakeInputPlugin() {
  const handlers: { pointerdown: ScenePointerDown[]; pointerup: ScenePointerUp[] } = {
    pointerdown: [],
    pointerup: [],
  };
  const plugin = {
    keyboard: { on: vi.fn(), off: vi.fn() },
    on: (event: 'pointerdown' | 'pointerup', fn: ScenePointerDown | ScenePointerUp) => {
      if (event === 'pointerdown') handlers.pointerdown.push(fn as ScenePointerDown);
      else handlers.pointerup.push(fn as ScenePointerUp);
    },
    off: vi.fn(),
  } as unknown as InputPlugin;
  return {
    plugin,
    pointerDown: (pointer: ScenePointer, currentlyOver: unknown[] = []) => {
      for (const fn of handlers.pointerdown) fn(pointer, currentlyOver);
    },
    pointerUp: (pointer: ScenePointer) => {
      for (const fn of handlers.pointerup) fn(pointer, []);
    },
  };
}

// A scene pointer at a client point on the canvas, labelled with its pointer type.
function pointerAt(clientX: number, clientY: number, pointerType: 'mouse' | 'touch'): ScenePointer {
  return {
    worldX: clientX / 2,
    event: { clientX, clientY, target: canvas, pointerType } as ScenePointer['event'],
  };
}

// Fake walk driver: walkToX is a spy so the test can count calls and read the argument.
function fakeWalk(): WalkDriver & { walkToX: ReturnType<typeof vi.fn> } {
  return {
    setTarget: vi.fn(),
    start: vi.fn(),
    walkToX: vi.fn(),
  };
}

// Press and release a pointer at the given points, the way a tap or a drag arrives.
function press(
  input: ReturnType<typeof fakeInputPlugin>,
  down: ScenePointer,
  up: ScenePointer,
): void {
  input.pointerDown(down, []);
  input.pointerUp(up);
}

describe('floor tap', () => {
  let layer: InputLayer | null = null;
  let uiElement: HTMLElement | null = null;

  beforeEach(() => {
    layer = null;
    uiElement = null;
  });

  afterEach(() => {
    layer?.destroy();
    uiElement?.remove();
  });

  it('touch tap walks the boy once, to the game x mapped from the touch point', () => {
    // Given a floor-only input layer with a walk driver and a fake input plugin
    const input = fakeInputPlugin();
    const walk = fakeWalk();
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk);

    // When a touch taps the floor at client x 200 (game x 100)
    press(input, pointerAt(200, 60, 'touch'), pointerAt(200, 60, 'touch'));

    // Then walkToX is called exactly once with x 100
    expect(walk.walkToX).toHaveBeenCalledTimes(1);
    expect(walk.walkToX).toHaveBeenCalledWith(100);
  });

  it('mouse tap walks the boy once, to the game x mapped from the mouse point', () => {
    // Given a floor-only input layer with a walk driver and a fake input plugin
    const input = fakeInputPlugin();
    const walk = fakeWalk();
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk);

    // When a mouse taps the floor at client x 300 (game x 150)
    press(input, pointerAt(300, 80, 'mouse'), pointerAt(300, 80, 'mouse'));

    // Then walkToX is called exactly once with x 150
    expect(walk.walkToX).toHaveBeenCalledTimes(1);
    expect(walk.walkToX).toHaveBeenCalledWith(150);
  });

  it('drag of 30 px on the floor never walks the boy', () => {
    // Given a floor-only input layer with a walk driver and a fake input plugin
    const input = fakeInputPlugin();
    const walk = fakeWalk();
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk);

    // When the pointer is pressed at client x 200 and released 30 px to the right
    press(input, pointerAt(200, 60, 'mouse'), pointerAt(230, 60, 'mouse'));

    // Then walkToX is never called
    expect(walk.walkToX).toHaveBeenCalledTimes(0);
  });

  it('press inside a data-ui-block element never walks the boy', () => {
    // Given a UI element marked data-ui-block covering client x 0 to 100, y 0 to 40 in jsdom
    uiElement = document.createElement('div');
    uiElement.setAttribute('data-ui-block', '');
    uiElement.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 100, height: 40, right: 100, bottom: 40, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    document.body.appendChild(uiElement);
    const input = fakeInputPlugin();
    const walk = fakeWalk();
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk);

    // When the pointer is pressed and released inside that element at client (50, 20)
    press(input, pointerAt(50, 20, 'mouse'), pointerAt(50, 20, 'mouse'));

    // Then walkToX is never called
    expect(walk.walkToX).toHaveBeenCalledTimes(0);
  });

  it('floor pointer-up maps once', () => {
    // Given a 1120x630 canvas at offset (0, 107) and a floor-only input layer with a walk driver
    const offsetCanvas = {
      getBoundingClientRect: () => ({
        left: 0,
        top: 107,
        width: 1120,
        height: 630,
        right: 1120,
        bottom: 737,
        x: 0,
        y: 107,
        toJSON: () => ({}),
      }),
    };
    const input = fakeInputPlugin();
    const walk = fakeWalk();
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, offsetCanvas);

    // When the mouse taps empty floor at DOM client (900, 400); Phaser's own worldX is not the mapped value
    const event = { clientX: 900, clientY: 400, target: offsetCanvas, pointerType: 'mouse' } as ScenePointer['event'];
    press(input, { worldX: 0, event }, { worldX: 0, event });

    // Then walkToX is called exactly once with x 900 / 1120 * GAME_WIDTH
    expect(walk.walkToX).toHaveBeenCalledTimes(1);
    expect(walk.walkToX).toHaveBeenCalledWith((900 / 1120) * GAME_WIDTH);
  });

  it('floorX ignores event.target: a press whose target is an overlay div maps through the game canvas rect to x about 386', () => {
    // Given the game canvas rect at offset (0, 107) with size 1120x630, and a floor-only input layer built with that canvas
    const gameCanvas = {
      getBoundingClientRect: () => ({
        left: 0,
        top: 107,
        width: 1120,
        height: 630,
        right: 1120,
        bottom: 737,
        x: 0,
        y: 107,
        toJSON: () => ({}),
      }),
    };
    const input = fakeInputPlugin();
    const walk = fakeWalk();
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, gameCanvas);

    // When the mouse presses and releases on the floor at screen x 900, and the event target is an overlay div
    const overlay = document.createElement('div');
    const event = { clientX: 900, clientY: 400, target: overlay, pointerType: 'mouse' } as ScenePointer['event'];
    press(input, { worldX: 0, event }, { worldX: 0, event });

    // Then the walk driver receives x about 386, which is 900 / (1120 / GAME_WIDTH)
    expect(walk.walkToX).toHaveBeenCalledTimes(1);
    expect(walk.walkToX.mock.calls[0][0]).toBeCloseTo(900 / (1120 / GAME_WIDTH), 6);
    expect(walk.walkToX.mock.calls[0][0]).toBeCloseTo(386, 0);
  });
});

describe('tap drag and UI press', () => {
  let layer: InputLayer | null = null;
  let header: HTMLElement | null = null;

  beforeEach(() => {
    layer = null;
    header = null;
  });

  afterEach(() => {
    layer?.destroy();
    header?.remove();
  });

  it('touch tap within TAP_THRESHOLD_PX walks once: a touch down and up 3 px apart calls walkToX once', () => {
    // Given a floor-only input layer with a walk driver and a fake input plugin
    const input = fakeInputPlugin();
    const walk = fakeWalk();
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk);

    // When a touch goes down at client (200, 60) and is released 3 px away at (203, 60)
    press(input, pointerAt(200, 60, 'touch'), pointerAt(203, 60, 'touch'));

    // Then walkToX is called exactly once
    expect(walk.walkToX).toHaveBeenCalledTimes(1);
  });

  it('drag beyond TAP_THRESHOLD_PX never walks: a pointer released 20 px past the threshold calls walkToX zero times', () => {
    // Given a floor-only input layer with a walk driver and a fake input plugin
    const input = fakeInputPlugin();
    const walk = fakeWalk();
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk);

    // When the pointer goes down at client (100, 300) and is released at (100 + TAP_THRESHOLD_PX + 10, 300)
    press(input, pointerAt(100, 300, 'mouse'), pointerAt(100 + TAP_THRESHOLD_PX + 10, 300, 'mouse'));

    // Then walkToX is never called
    expect(walk.walkToX).toHaveBeenCalledTimes(0);
  });

  it('pointer-down inside a data-ui-block header never walks: a press over the header calls walkToX zero times', () => {
    // Given a header marked data-ui-block covering client x 0 to 480, y 0 to 40 in jsdom
    header = document.createElement('header');
    header.setAttribute('data-ui-block', '');
    header.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 480, height: 40, right: 480, bottom: 40, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    document.body.appendChild(header);
    const input = fakeInputPlugin();
    const walk = fakeWalk();
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk);

    // When the pointer is pressed and released over the header at client (200, 20)
    press(input, pointerAt(200, 20, 'mouse'), pointerAt(200, 20, 'mouse'));

    // Then walkToX is never called
    expect(walk.walkToX).toHaveBeenCalledTimes(0);
  });
});

describe('tap and drag', () => {
  let layer: InputLayer | null = null;
  let uiElement: HTMLElement | null = null;

  beforeEach(() => {
    layer = null;
    uiElement = null;
  });

  afterEach(() => {
    layer?.destroy();
    uiElement?.remove();
  });

  it('mouse tap within TAP_THRESHOLD_PX walks once: a mouse down and up 4 px apart calls walkToX once', () => {
    // Given a floor-only input layer with a walk driver and a fake input plugin
    const input = fakeInputPlugin();
    const walk = fakeWalk();
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk);

    // When a mouse goes down at client (200, 60) and is released 4 px away at (204, 60)
    press(input, pointerAt(200, 60, 'mouse'), pointerAt(204, 60, 'mouse'));

    // Then walkToX is called exactly once
    expect(walk.walkToX).toHaveBeenCalledTimes(1);
  });

  it('touch drag beyond TAP_THRESHOLD_PX never walks: a touch released 30 px away calls walkToX zero times', () => {
    // Given a floor-only input layer with a walk driver and a fake input plugin
    const input = fakeInputPlugin();
    const walk = fakeWalk();
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk);

    // When a touch goes down at client (100, 300) and is released at (130, 300)
    press(input, pointerAt(100, 300, 'touch'), pointerAt(130, 300, 'touch'));

    // Then walkToX is never called
    expect(walk.walkToX).toHaveBeenCalledTimes(0);
  });

  it('touch press inside a data-ui-block element never walks: a touch down and up at client (50, 20) calls walkToX zero times', () => {
    // Given a UI element marked data-ui-block covering client x 0 to 100, y 0 to 40 in jsdom
    uiElement = document.createElement('div');
    uiElement.setAttribute('data-ui-block', '');
    uiElement.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 100, height: 40, right: 100, bottom: 40, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    document.body.appendChild(uiElement);
    const input = fakeInputPlugin();
    const walk = fakeWalk();
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk);

    // When a touch goes down and is released inside that element at client (50, 20)
    press(input, pointerAt(50, 20, 'touch'), pointerAt(50, 20, 'touch'));

    // Then walkToX is never called
    expect(walk.walkToX).toHaveBeenCalledTimes(0);
  });
});
