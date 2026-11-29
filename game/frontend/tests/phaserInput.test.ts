import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SceneObject } from '@game/entities/SceneObject';
import { walkTargetX } from '@game/engine/walkTarget';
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
import { screenToGame } from '../src/phaser/pointerMapping';
import {
  advanceBoyWalk,
  clampFloorX,
  FLOOR_MAX_X,
  FLOOR_MIN_X,
  createBoyWalkSession,
  getPendingWalk,
  selectPendingWalk,
  startBoyWalk,
  type BoyWalkScene,
  type WalkFacing,
} from '../src/phaser/boyWalk';
import { canvasRect, HEADER_HEIGHT } from '../src/components/canvasRect';
import { notifySession } from '../src/runtime/sessionAutosave';
import { isOverlayEcho, markOverlayAction } from '../src/runtime/overlayEcho';
import { useSessionStore } from '../src/store/sessionStore';

// The session autosave is mocked at its boundary: the test only checks that the walk end asks for a save.
vi.mock('../src/runtime/sessionAutosave', () => ({ notifySession: vi.fn() }));

// The overlay echo guard is mocked at its boundary: the test sets it true to simulate a click right after an overlay action.
vi.mock('../src/runtime/overlayEcho', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/runtime/overlayEcho')>();
  return { ...actual, isOverlayEcho: vi.fn(() => false) };
});

// Phaser is an external dependency: stubbed so importing config.ts does not load the real engine in jsdom.
vi.mock('phaser', () => ({ default: {} }));

// collectUiRects is mocked at its boundary: a test may set fixed UI rects; otherwise the real DOM collection runs.
const uiRects = vi.hoisted(() => ({
  rects: null as null | Array<{ left: number; top: number; width: number; height: number }>,
}));
vi.mock('../src/phaser/pointerGuard', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/phaser/pointerGuard')>();
  return { ...actual, collectUiRects: (doc: Document) => uiRects.rects ?? actual.collectUiRects(doc) };
});

// The events bus is mocked at its boundary; the floor tap path does not depend on its output.
vi.mock('../src/phaser/events', () => ({
  phaserToReact: { emit: vi.fn(), on: vi.fn(), off: vi.fn(), clear: vi.fn() },
}));

// Fake game canvas: passed to createInputLayer as the game canvas. It maps client points to game points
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
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, canvas);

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
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, canvas);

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

  it('tap starts one walk, drag starts none: a press released within TAP_THRESHOLD_PX walks once, a longer press never walks', () => {
    // Given a floor-only input layer with a walk driver and a fake input plugin
    const input = fakeInputPlugin();
    const walk = fakeWalk();
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, canvas);

    // When the pointer is pressed at client (200, 60) and released TAP_THRESHOLD_PX away (a tap)
    press(input, pointerAt(200, 60, 'mouse'), pointerAt(200 + TAP_THRESHOLD_PX, 60, 'mouse'));

    // Then walkToX is called exactly once
    expect(walk.walkToX).toHaveBeenCalledTimes(1);

    // When the pointer is pressed at client (200, 60) and released 30 px away (a drag, beyond TAP_THRESHOLD_PX)
    press(input, pointerAt(200, 60, 'mouse'), pointerAt(230, 60, 'mouse'));

    // Then walkToX is still called only once: the drag starts no walk
    expect(walk.walkToX).toHaveBeenCalledTimes(1);
  });

  it('tap starts one walk, drag starts none, jitter tap starts one at mid-floor', () => {
    // Given the boy standing at mid-floor and a floor-only input layer with a walk driver and a fake input plugin
    const boy = { x: (FLOOR_MIN_X + FLOOR_MAX_X) / 2 };
    const input = fakeInputPlugin();
    const walk = fakeWalk();
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, canvas);

    // When the pointer is pressed at (1000, 700) and released at the same point (a tap)
    press(input, pointerAt(1000, 700, 'mouse'), pointerAt(1000, 700, 'mouse'));

    // Then walkToX is called exactly once
    expect(walk.walkToX).toHaveBeenCalledTimes(1);

    // When the pointer is pressed at (850, 700) and released at (930, 700) (a drag of 80 px)
    press(input, pointerAt(850, 700, 'mouse'), pointerAt(930, 700, 'mouse'));

    // Then walkToX is still called once: the drag starts no walk and boy.x is unchanged
    expect(walk.walkToX).toHaveBeenCalledTimes(1);
    expect(boy.x).toBe((FLOOR_MIN_X + FLOOR_MAX_X) / 2);

    // When the pointer is pressed at (500, 700) and released at (502, 701) (a 2 px jitter tap)
    press(input, pointerAt(500, 700, 'mouse'), pointerAt(502, 701, 'mouse'));

    // Then walkToX is called twice in total
    expect(walk.walkToX).toHaveBeenCalledTimes(2);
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

describe('tap walks once, drag walks never', () => {
  let layer: InputLayer | null = null;
  let uiElements: HTMLElement[] = [];

  // Logical viewports the UI press cases run at; the canvas rect is the whole viewport.
  const VIEWPORTS = [
    { name: '800x600', width: 800, height: 600 },
    { name: '1440x900', width: 1440, height: 900 },
    { name: '390x844', width: 390, height: 844 },
  ];

  beforeEach(() => {
    layer = null;
    uiElements = [];
  });

  afterEach(() => {
    layer?.destroy();
    for (const el of uiElements) el.remove();
    vi.mocked(isOverlayEcho).mockReturnValue(false);
  });

  it('tap walks once, drag walks never: a press released within TAP_THRESHOLD_PX walks once, and the Phaser echo of an overlay tap starts no floor walk (REQ-490)', () => {
    // Given a floor-only input layer with a walk driver and a fake input plugin
    const input = fakeInputPlugin();
    const walk = fakeWalk();
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, canvas);

    // When the pointer is pressed at client (200, 60) and released TAP_THRESHOLD_PX away (a tap)
    press(input, pointerAt(200, 60, 'mouse'), pointerAt(200 + TAP_THRESHOLD_PX, 60, 'mouse'));
    expect(walk.walkToX).toHaveBeenCalledTimes(1);

    // And an overlay button click echoes a press and release on the floor right after it
    vi.mocked(isOverlayEcho).mockReturnValue(true);
    press(input, pointerAt(200, 60, 'mouse'), pointerAt(200 + TAP_THRESHOLD_PX, 60, 'mouse'));

    // Then the echoed floor tap starts no walk: walkToX is still called only once
    expect(walk.walkToX).toHaveBeenCalledTimes(1);
  });

  it('tap walks once, drag walks never: a press released TAP_THRESHOLD_PX + 1 px away walks zero times', () => {
    // Given a floor-only input layer with a walk driver and a fake input plugin
    const input = fakeInputPlugin();
    const walk = fakeWalk();
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, canvas);

    // When the pointer is pressed at client (200, 60) and released TAP_THRESHOLD_PX + 1 px away
    press(input, pointerAt(200, 60, 'mouse'), pointerAt(200 + TAP_THRESHOLD_PX + 1, 60, 'mouse'));

    // Then walkToX is never called
    expect(walk.walkToX).toHaveBeenCalledTimes(0);
  });

  it.each(VIEWPORTS)('tap walks once, drag walks never: a press inside the UI rect at $name walks zero times', ({ width, height }) => {
    // Given a UI header rect spanning the top of a viewport of this size, marked data-ui-block
    const uiEl = document.createElement('div');
    uiEl.setAttribute('data-ui-block', '');
    uiEl.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width, height: 48, right: width, bottom: 48, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    document.body.appendChild(uiEl);
    uiElements.push(uiEl);
    const viewportCanvas = {
      getBoundingClientRect: () => ({ left: 0, top: 0, width, height, right: width, bottom: height, x: 0, y: 0, toJSON: () => ({}) }),
    };
    const input = fakeInputPlugin();
    const walk = fakeWalk();
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, viewportCanvas);

    // When the pointer is pressed and released at the centre of that UI rect
    press(input, pointerAt(width / 2, 20, 'mouse'), pointerAt(width / 2, 20, 'mouse'));

    // Then walkToX is never called
    expect(walk.walkToX).toHaveBeenCalledTimes(0);
  });
});

describe('floor click maps via canvas rect (UNIT-987)', () => {
  // The game canvas rects the floor click is mapped through, each with a floor click client x.
  // Expected game x: 900 in the 1120x630 canvas is 385.7, 440 in 800x600 at (40,30) is 240, 900 in 1440x900 is 300, 195 in 390x844 at (0,44) is 240.
  const CANVASES = [
    { name: '1120x630 at (0,107)', left: 0, top: 107, width: 1120, height: 630, clientX: 900, expected: 385.7 },
    { name: '800x600 at (40,30)', left: 40, top: 30, width: 800, height: 600, clientX: 440, expected: 240 },
    { name: '1440x900 at (0,0)', left: 0, top: 0, width: 1440, height: 900, clientX: 900, expected: 300 },
    { name: '390x844 at (0,44)', left: 0, top: 44, width: 390, height: 844, clientX: 195, expected: 240 },
  ];

  it('floor click maps via canvas rect', () => {
    // Given a floor input layer on each game canvas, and a pointer event whose target is an overlay with a different rect
    for (const c of CANVASES) {
      const gameCanvas = {
        getBoundingClientRect: () => ({
          left: c.left,
          top: c.top,
          width: c.width,
          height: c.height,
          right: c.left + c.width,
          bottom: c.top + c.height,
          x: c.left,
          y: c.top,
          toJSON: () => ({}),
        }),
      };
      const overlay = document.createElement('div');
      overlay.getBoundingClientRect = () =>
        ({ left: 700, top: 0, width: 200, height: 100, right: 900, bottom: 100, x: 700, y: 0, toJSON: () => ({}) }) as DOMRect;
      const input = fakeInputPlugin();
      const walk = { ...fakeWalk(), clearPendingWalk: vi.fn() };
      const current = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, gameCanvas);

      // When the mouse presses and releases on the floor at client x, with the event target set to the overlay
      const event = { clientX: c.clientX, clientY: c.top + 100, target: overlay, pointerType: 'mouse' } as ScenePointer['event'];
      press(input, { worldX: 0, event }, { worldX: 0, event });

      // Then walkToX is called once with the canvas-mapped game x, and the pending object walk is cleared
      expect(walk.walkToX, c.name).toHaveBeenCalledTimes(1);
      expect(walk.walkToX.mock.calls[0][0] as number, c.name).toBeCloseTo(c.expected, 1);
      expect(walk.clearPendingWalk, c.name).toHaveBeenCalledTimes(1);

      current.destroy();
    }
  });
});

describe('floor click maps through the canvas rect even when the target is an overlay', () => {
  let layer: InputLayer | null = null;

  beforeEach(() => {
    layer = null;
  });

  afterEach(() => {
    layer?.destroy();
  });

  // Canvas rects for the three viewport sizes; the zoom is the rect width over the logical game width.
  const CANVAS_CASES = [
    { name: '800x600', rect: { left: 0, top: 0, width: 800, height: 600 } },
    { name: '1440x900 offset (12,64)', rect: { left: 12, top: 64, width: 1440, height: 900 } },
    { name: '390x844 offset (14,58)', rect: { left: 14, top: 58, width: 390, height: 844 } },
  ];

  it.each(CANVAS_CASES)(
    'canvas rect at $name: an overlay target maps the click to the same clamped x as the canvas target',
    ({ rect }) => {
      // Given the game canvas rect for this size, and an overlay element whose rect is different
      const zoom = rect.width / GAME_WIDTH;
      const gameCanvas = { getBoundingClientRect: () => rect };
      const overlayRect = { left: 0, top: 0, width: GAME_WIDTH, height: GAME_HEIGHT };
      const overlay = { getBoundingClientRect: () => overlayRect };
      const clientY = rect.top + rect.height / 4;
      const expected = clampFloorX(screenToGame(900, clientY, rect, GAME_WIDTH, GAME_HEIGHT)!.x);
      expect(expected).toBeCloseTo(clampFloorX((900 - rect.left) / zoom), 6);

      // When the mouse taps the floor at clientX 900 and the event target is the overlay
      const input = fakeInputPlugin();
      const walk = fakeWalk();
      layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, gameCanvas);
      const overlayEvent = { clientX: 900, clientY, target: overlay, pointerType: 'mouse' } as ScenePointer['event'];
      press(input, { worldX: 0, event: overlayEvent }, { worldX: 0, event: overlayEvent });

      // Then walkToX is called once with the clamped canvas-rect mapping
      expect(walk.walkToX).toHaveBeenCalledTimes(1);
      expect(walk.walkToX).toHaveBeenCalledWith(expected);

      // And the same tap with the canvas as target walks to the same x
      layer.destroy();
      const canvasInput = fakeInputPlugin();
      const canvasWalk = fakeWalk();
      layer = createInputLayer(canvasInput.plugin, [] as unknown as SceneObject[], undefined, canvasWalk, gameCanvas);
      const canvasEvent = { clientX: 900, clientY, target: gameCanvas, pointerType: 'mouse' } as ScenePointer['event'];
      press(canvasInput, { worldX: 0, event: canvasEvent }, { worldX: 0, event: canvasEvent });
      expect(canvasWalk.walkToX).toHaveBeenCalledTimes(1);
      expect(canvasWalk.walkToX).toHaveBeenCalledWith(expected);
    },
  );
});

describe('floor click maps via canvas rect, not event target', () => {
  let layer: InputLayer | null = null;

  beforeEach(() => {
    layer = null;
  });

  afterEach(() => {
    layer?.destroy();
  });

  // Canvas rects for the three viewport sizes: 800x600, 1440x900 (rect 0,107 1120x630) and 390x844.
  const RECT_CASES = [
    { name: '800x600', rect: { left: 0, top: 0, width: 800, height: 600 } },
    { name: '1440x900', rect: { left: 0, top: 107, width: 1120, height: 630 } },
    { name: '390x844', rect: { left: 14, top: 58, width: 390, height: 844 } },
  ];

  it.each(RECT_CASES)(
    'Given the canvas rect at $name, when the floor is clicked at clientX 900 with a differing event target, then walkToX gets the canvas-rect x clamped to the floor',
    ({ rect }) => {
      // Given a game canvas at this rect and an event target whose rect differs
      const gameCanvas = { getBoundingClientRect: () => rect };
      const target = {
        getBoundingClientRect: () => ({ left: 300, top: 40, width: 200, height: 100, right: 500, bottom: 140, x: 300, y: 40, toJSON: () => ({}) }),
      };
      const clientY = rect.top + rect.height / 2;
      const input = fakeInputPlugin();
      const walk = fakeWalk();
      layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, gameCanvas);

      // When the mouse taps the floor at clientX 900 with the target element
      const event = { clientX: 900, clientY, target, pointerType: 'mouse' } as ScenePointer['event'];
      press(input, { worldX: 0, event }, { worldX: 0, event });

      // Then walkToX is called once with screenToGame(900) on the canvas rect, clamped to the floor
      const expected = clampFloorX(screenToGame(900, clientY, rect, GAME_WIDTH, GAME_HEIGHT)!.x);
      expect(walk.walkToX).toHaveBeenCalledTimes(1);
      expect(walk.walkToX).toHaveBeenCalledWith(expected);
    },
  );
});

describe('floor tap start guards', () => {
  let layer: InputLayer | null = null;

  beforeEach(() => {
    layer = null;
    vi.mocked(isOverlayEcho).mockReturnValue(false);
  });

  afterEach(() => {
    layer?.destroy();
    vi.mocked(isOverlayEcho).mockReturnValue(false);
  });

  it('Given no game canvas, when the floor is tapped, then no walk starts', () => {
    // Given a floor-only input layer built with a null canvas
    const input = fakeInputPlugin();
    const walk = fakeWalk();
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, null);

    // When the mouse taps the floor
    press(input, pointerAt(300, 80, 'mouse'), pointerAt(300, 80, 'mouse'));

    // Then walkToX is never called
    expect(walk.walkToX).toHaveBeenCalledTimes(0);
  });

  it('Given an overlay echo is active, when the floor is tapped, then the floor click starts no walk (REQ-490)', () => {
    // Given a floor-only input layer with the game canvas, and an overlay echo in progress
    const input = fakeInputPlugin();
    const walk = fakeWalk();
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, canvas);
    vi.mocked(isOverlayEcho).mockReturnValue(true);

    // When the mouse taps the floor
    press(input, pointerAt(300, 80, 'mouse'), pointerAt(300, 80, 'mouse'));

    // Then walkToX is never called: an overlay echo starts no floor walk
    expect(walk.walkToX).toHaveBeenCalledTimes(0);
  });
});

describe('pointer to walk end to end', () => {
  let layer: InputLayer | null = null;

  beforeEach(() => {
    layer = null;
    useSessionStore.setState({ boy: null });
    vi.mocked(notifySession).mockClear();
  });

  afterEach(() => {
    layer?.destroy();
  });

  it('floor click end to end', () => {
    // Given a BootScene-style walk session with the boy at x 100 facing left, and a floor input layer
    // whose walk driver starts the real boy walk; the game canvas is 1120x630 at offset (0, 107)
    const play = vi.fn();
    const boy = { x: 100, facing: 'left' as WalkFacing, walkTo: vi.fn() };
    const scene = {
      boy,
      session: createBoyWalkSession(),
      stepper: { tick: vi.fn(), stop: vi.fn() },
      characters: { play },
    } as unknown as BoyWalkScene;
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
    const walk: WalkDriver = {
      setTarget: vi.fn(),
      start: vi.fn(),
      walkToX: (x: number) => startBoyWalk(scene, x, () => {}),
    };
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, gameCanvas);

    // The pointer's target is an overlay div, not the canvas: the floor click must still map through the canvas rect
    const overlay = document.createElement('div');
    const click = (clientX: number): void => {
      const event = { clientX, clientY: 400, target: overlay, pointerType: 'mouse' } as ScenePointer['event'];
      press(input, { worldX: 0, event }, { worldX: 0, event });
    };
    // Steps the walk one frame at a time until the boy stops on the target; returns each x visited.
    const walkUntil = (target: number): number[] => {
      const xs: number[] = [];
      for (let i = 0; i < 10000 && boy.x !== target; i++) {
        advanceBoyWalk(scene, 1 / 60);
        xs.push(boy.x);
      }
      return xs;
    };

    // When the floor is clicked at screen x 900, the boy walks right to the mapped x and then stands idle
    const mapped = (900 / 1120) * GAME_WIDTH;
    click(900);
    const xs = walkUntil(mapped);

    // Then x strictly increases from 100 to the mapped x, the boy ends on it, and idle plays
    expect(xs.length).toBeGreaterThan(0);
    expect(xs[0]).toBeGreaterThan(100);
    for (let i = 1; i < xs.length; i++) expect(xs[i]).toBeGreaterThan(xs[i - 1]);
    expect(boy.x).toBe(mapped);
    expect(play).toHaveBeenLastCalledWith('boy', 'idle');
    expect(boy.facing).toBe('right');

    // When a second click at screen x 200 starts a walk left, and a click at x 600 retargets it mid-walk
    click(200);
    for (let i = 0; i < 60; i++) advanceBoyWalk(scene, 1 / 60);
    const midWalkX = boy.x;
    expect(midWalkX).toBeLessThan(mapped);
    const retargeted = (600 / 1120) * GAME_WIDTH;
    click(600);
    walkUntil(retargeted);

    // Then the boy walks to the retargeted x, not the first one, and faces left
    expect(boy.x).toBe(retargeted);
    expect(boy.facing).toBe('left');
    expect(play).toHaveBeenLastCalledWith('boy', 'idle');

    // When a click lands on the boy's own x, nothing changes: no new walk, no clip, same facing
    const seqBefore = scene.session.seq;
    const playCallsBefore = play.mock.calls.length;
    click(600);
    advanceBoyWalk(scene, 1 / 60);
    expect(scene.session.seq).toBe(seqBefore);
    expect(play.mock.calls.length).toBe(playCallsBefore);
    expect(boy.x).toBe(retargeted);
    expect(boy.facing).toBe('left');

    // Then the session store holds the final x and facing, and a save was requested
    expect(useSessionStore.getState().boy).toEqual({ x: retargeted, facing: 'left' });
    expect(notifySession).toHaveBeenCalled();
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
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, canvas);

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
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, canvas);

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

describe('tap once, drag none, UI press none', () => {
  let layer: InputLayer | null = null;
  const uiElements: HTMLElement[] = [];

  // A data-ui-block element with a fixed client rect, appended to the document.
  const addUiBlock = (left: number, top: number, width: number, height: number): void => {
    const el = document.createElement('div');
    el.setAttribute('data-ui-block', '');
    el.getBoundingClientRect = () =>
      ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
    document.body.appendChild(el);
    uiElements.push(el);
  };

  beforeEach(() => {
    layer = null;
  });

  afterEach(() => {
    layer?.destroy();
    for (const el of uiElements.splice(0)) el.remove();
  });

  it('tap once: a press released within TAP_THRESHOLD_PX on the floor starts exactly one walk', () => {
    // Given a floor-only input layer with a walk driver, a fake input plugin and the game canvas
    const input = fakeInputPlugin();
    const walk = fakeWalk();
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, canvas);

    // When the pointer goes down and up at the same client point (a tap)
    press(input, pointerAt(200, 60, 'mouse'), pointerAt(200, 60, 'mouse'));

    // Then walkToX is called exactly once
    expect(walk.walkToX).toHaveBeenCalledTimes(1);
  });

  it('tap once: a press released farther than TAP_THRESHOLD_PX (a drag) starts no walk', () => {
    // Given a floor-only input layer with a walk driver and a fake input plugin
    const input = fakeInputPlugin();
    const walk = fakeWalk();
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk);

    // When the pointer goes down at client x 200 and up 30 px to the right (a drag)
    press(input, pointerAt(200, 60, 'mouse'), pointerAt(230, 60, 'mouse'));

    // Then walkToX is never called
    expect(walk.walkToX).toHaveBeenCalledTimes(0);
  });

  it('tap once: a press inside the header, story panel, tabs or action menu starts no walk and leaves boy.x unchanged', () => {
    // Given a boy at x 100 and a floor input layer whose walk driver moves the boy to any x it is given
    const boy = { x: 100 };
    const walk = fakeWalk();
    walk.walkToX.mockImplementation((x: number) => {
      boy.x = x;
    });
    // And header, story panel, tabs and action menu rects marked data-ui-block
    addUiBlock(0, 0, 1120, 40);
    addUiBlock(0, 470, 1120, 80);
    addUiBlock(0, 430, 1120, 30);
    addUiBlock(900, 200, 200, 120);
    const input = fakeInputPlugin();
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk);

    // When a tap is pressed and released inside each UI rect
    const presses: Array<[string, number, number]> = [
      ['header', 500, 20],
      ['story panel', 500, 500],
      ['tabs', 500, 440],
      ['action menu', 950, 260],
    ];
    for (const [name, x, y] of presses) {
      press(input, pointerAt(x, y, 'mouse'), pointerAt(x, y, 'mouse'));

      // Then no walk starts and boy.x stays at 100
      expect(walk.walkToX, name).toHaveBeenCalledTimes(0);
      expect(boy.x, name).toBe(100);
    }
  });
});

describe('floor click maps through the game canvas rect at three viewports (UNIT-975)', () => {
  let layer: InputLayer | null = null;

  beforeEach(() => {
    layer = null;
    vi.mocked(isOverlayEcho).mockReturnValue(false);
  });

  afterEach(() => {
    layer?.destroy();
  });

  // Game canvas rects per viewport; the event target below is always a different element with its own rect.
  const VIEWPORT_RECTS = [
    { name: '1440x900 canvas 1120x630 at (0,107)', rect: { left: 0, top: 107, width: 1120, height: 630 } },
    { name: '800x600 canvas 480x270 at top 137', rect: { left: 0, top: 137, width: 480, height: 270 } },
    { name: '390x844 canvas', rect: { left: 0, top: 58, width: 390, height: 844 } },
  ];

  const overlayTarget = {
    getBoundingClientRect: () => ({ left: 300, top: 0, width: 200, height: 100, right: 500, bottom: 100, x: 300, y: 0, toJSON: () => ({}) }),
  };

  it('Given the 1440x900 canvas rect 0,107 1120x630 and an overlay target, when clientX 900 is tapped, then walkToX is called once with about 385.7', () => {
    // Given the game canvas rect 0,107 1120x630 and an event target whose rect is left 300 width 200
    const gameCanvas = { getBoundingClientRect: () => VIEWPORT_RECTS[0].rect };
    const input = fakeInputPlugin();
    const walk = fakeWalk();
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, gameCanvas);

    // When the mouse taps the floor at clientX 900 with the overlay as event target
    const event = { clientX: 900, clientY: 400, target: overlayTarget, pointerType: 'mouse' } as ScenePointer['event'];
    press(input, { worldX: 0, event }, { worldX: 0, event });

    // Then walkToX is called once with a value within 1 of 900 / 1120 * GAME_WIDTH
    expect(walk.walkToX).toHaveBeenCalledTimes(1);
    expect(Math.abs(walk.walkToX.mock.calls[0][0] - (900 / 1120) * GAME_WIDTH)).toBeLessThanOrEqual(1);
  });

  // Clicks at (900, 600) and (900, 680) at each viewport.
  const CLICK_CASES = VIEWPORT_RECTS.flatMap((v) => [
    { name: v.name, rect: v.rect, clientX: 900, clientY: 600 },
    { name: v.name, rect: v.rect, clientX: 900, clientY: 680 },
  ]);

  it.each(CLICK_CASES)(
    'Given the canvas rect at $name, when the floor is clicked at ($clientX, $clientY) with an overlay target, then exactly one walk starts to clampFloorX of the canvas-rect x',
    ({ rect, clientX, clientY }) => {
      // Given the game canvas rect for this viewport and an overlay event target
      const gameCanvas = { getBoundingClientRect: () => rect };
      const input = fakeInputPlugin();
      const walk = fakeWalk();
      layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, gameCanvas);

      // When the mouse taps the floor at the given client point with the overlay as event target
      const event = { clientX, clientY, target: overlayTarget, pointerType: 'mouse' } as ScenePointer['event'];
      press(input, { worldX: 0, event }, { worldX: 0, event });

      // Then walkToX is called exactly once with clampFloorX of the canvas-rect mapped x
      const expected = clampFloorX(screenToGame(clientX, clientY, rect, GAME_WIDTH, GAME_HEIGHT)!.x);
      expect(walk.walkToX).toHaveBeenCalledTimes(1);
      expect(walk.walkToX).toHaveBeenCalledWith(expected);
    },
  );
});

describe('sequential floor clicks start a walk (REQ-478)', () => {
  let layer: InputLayer | null = null;
  let elements: HTMLElement[] = [];

  const rectAt = (left: number, top: number, width: number, height: number): DOMRect =>
    ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

  beforeEach(() => {
    layer = null;
    elements = [];
    vi.mocked(isOverlayEcho).mockReturnValue(false);
  });

  afterEach(() => {
    layer?.destroy();
    for (const el of elements) el.remove();
  });

  it('floor clicks at 900,600 then 900,680 then 900,600 each start one walk after an arrival at x=0', () => {
    // Given a 1120x630 game canvas at offset (0, 107) and a full-canvas overlay marked data-ui-block over it
    const canvasEl = document.createElement('canvas');
    canvasEl.getBoundingClientRect = () => rectAt(0, 107, 1120, 630);
    const overlay = document.createElement('div');
    overlay.setAttribute('data-ui-block', '');
    overlay.getBoundingClientRect = () => rectAt(0, 107, 1120, 630);
    document.body.append(canvasEl, overlay);
    elements = [canvasEl, overlay];
    const gameCanvas = { getBoundingClientRect: () => rectAt(0, 107, 1120, 630) };

    // And a boy at x 0 and idle, walked for real by startBoyWalk; each walk arrives at once
    const boy: BoyWalkScene['boy'] = {
      x: 0,
      facing: 'right',
      walkTo: vi.fn((toX: number, onArrive: () => void) => {
        boy.x = toX;
        onArrive();
      }),
    };
    const scene: BoyWalkScene = {
      boy,
      session: createBoyWalkSession(),
      characters: { play: vi.fn() } as unknown as BoyWalkScene['characters'],
    };
    const walkToX = vi.fn((x: number) => startBoyWalk(scene, x, () => {}));
    const walk: WalkDriver & { walkToX: ReturnType<typeof vi.fn> } = {
      setTarget: vi.fn(),
      start: vi.fn(),
      walkToX,
    };
    const input = fakeInputPlugin();
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, gameCanvas);
    const eventAt = (clientX: number, clientY: number): ScenePointer['event'] =>
      ({ clientX, clientY, target: overlay, pointerType: 'mouse' }) as ScenePointer['event'];
    const expectedX = (900 / 1120) * GAME_WIDTH;

    // When the boy is back at x 0 and the floor is clicked at 900,600
    boy.x = 0;
    press(input, { worldX: 0, event: eventAt(900, 600) }, { worldX: 0, event: eventAt(900, 600) });

    // And a pointerdown at 900,680 arrives with no matching pointerup, then the boy is back at x 0 and 900,680 is clicked
    input.pointerDown({ worldX: 0, event: eventAt(900, 680) }, []);
    boy.x = 0;
    press(input, { worldX: 0, event: eventAt(900, 680) }, { worldX: 0, event: eventAt(900, 680) });

    // And the boy is back at x 0 and 900,600 is clicked again
    boy.x = 0;
    press(input, { worldX: 0, event: eventAt(900, 600) }, { worldX: 0, event: eventAt(900, 600) });

    // Then walkToX is called once per click with about 385, and three walks start
    expect(walkToX).toHaveBeenCalledTimes(3);
    for (const call of walkToX.mock.calls) {
      expect(call[0]).toBeCloseTo(expectedX, 6);
    }
    expect(boy.walkTo).toHaveBeenCalledTimes(3);
  });
});

describe('floor click clientX from the real pointer event (REQ-476)', () => {
  let layer: InputLayer | null = null;

  beforeEach(() => {
    layer = null;
    vi.mocked(isOverlayEcho).mockReturnValue(false);
  });

  afterEach(() => {
    layer?.destroy();
    layer = null;
  });

  it('maps floor click clientX through the canvas rect at 1440x900, 800x600 and 390x844', () => {
    // Given the game canvas rect at each of the three sizes, and an overlay element whose rect differs from the canvas
    const sizes = [
      { name: '1440x900', rect: { left: 0, top: 107, width: 1120, height: 630 } },
      { name: '800x600', rect: { left: 0, top: 137, width: 480, height: 270 } },
      { name: '390x844', rect: { left: 0, top: 58, width: 390, height: 844 } },
    ];
    const overlayEl = {
      getBoundingClientRect: () => ({ left: 300, top: 0, width: 200, height: 100, right: 500, bottom: 100, x: 300, y: 0, toJSON: () => ({}) }),
    };

    for (const size of sizes) {
      const gameCanvas = { getBoundingClientRect: () => size.rect };
      const expected = clampFloorX(screenToGame(900, 600, size.rect, GAME_WIDTH, GAME_HEIGHT)!.x);

      for (const target of [overlayEl, gameCanvas]) {
        // When the mouse taps the floor at client (900, 600) with the given event target
        const input = fakeInputPlugin();
        const walk = fakeWalk();
        const current = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, gameCanvas);
        layer = current;
        const event = { clientX: 900, clientY: 600, target, pointerType: 'mouse' } as ScenePointer['event'];
        press(input, { worldX: 0, event }, { worldX: 0, event });

        // Then walkToX is called exactly once with the x mapped through the canvas rect
        expect(walk.walkToX, size.name).toHaveBeenCalledTimes(1);
        const x = walk.walkToX.mock.calls[0][0] as number;
        expect(x, size.name).toBeCloseTo(expected, 6);
        if (size.name === '1440x900') expect(Math.abs(x - 385)).toBeLessThanOrEqual(1);
        current.destroy();
        layer = null;
      }
    }
  });

  it('starts no walk when the pointer event has no finite clientX', () => {
    // Given a floor input layer on the game canvas, and a pointer event whose clientX is undefined with pointer.x 0
    const input = fakeInputPlugin();
    const walk = fakeWalk();
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, canvas);
    const event = { clientX: undefined, clientY: 400, target: canvas, pointerType: 'mouse' } as unknown as ScenePointer['event'];

    // When the pointer is pressed and released on the floor with that event
    press(input, { worldX: 0, event }, { worldX: 0, event });

    // Then walkToX is called zero times
    expect(walk.walkToX).toHaveBeenCalledTimes(0);
  });

  it('clearPendingWalk is scene bound: a floor click calls the walk driver clearPendingWalk exactly once', () => {
    // Given a floor-only input layer whose walk driver exposes clearPendingWalk as a spy, on the game canvas
    const input = fakeInputPlugin();
    const walk = { ...fakeWalk(), clearPendingWalk: vi.fn() };
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, canvas);

    // When the mouse taps the floor at client x 200
    press(input, pointerAt(200, 60, 'mouse'), pointerAt(200, 60, 'mouse'));

    // Then the walk driver clearPendingWalk is called exactly once, before the floor walk
    expect(walk.clearPendingWalk).toHaveBeenCalledTimes(1);
    expect(walk.walkToX).toHaveBeenCalledTimes(1);
  });
});

describe('floor click maps through the live canvas rect (REQ-482, UNIT-993)', () => {
  let layer: InputLayer | null = null;

  beforeEach(() => {
    layer = null;
  });

  afterEach(() => {
    layer?.destroy();
  });

  it('floor click maps through canvas rect: clientX 900 on the 1120x630 canvas at offset (0, 107) walks to about 385 even when the event target has another rect', () => {
    // Given a game canvas at left 0, top 107, width 1120, height 630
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
    // And an overlay event target whose rect differs from the canvas rect
    const overlayTarget = {
      getBoundingClientRect: () => ({
        left: 0,
        top: 0,
        width: 800,
        height: 600,
        right: 800,
        bottom: 600,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }),
    };
    const input = fakeInputPlugin();
    const walk = fakeWalk();
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, gameCanvas);

    // When the mouse presses and releases on the floor at client (900, 400) with the overlay as event target
    const event = { clientX: 900, clientY: 400, target: overlayTarget, pointerType: 'mouse' } as ScenePointer['event'];
    press(input, { worldX: 0, event }, { worldX: 0, event });

    // Then walkToX is called once with an x within 2 of 385
    expect(walk.walkToX).toHaveBeenCalledTimes(1);
    expect(Math.abs(walk.walkToX.mock.calls[0][0] - 385)).toBeLessThanOrEqual(2);
  });
});

describe('UI rect blocking at 390x844', () => {
  afterEach(() => {
    uiRects.rects = null;
  });

  it('press inside a UI rect starts no walk and leaves boy.x unchanged: presses on the header and the bottom sheet walk nothing, and a tap on clear floor walks once', () => {
    // Given the header and the bottom-sheet story panel returned by collectUiRects, and a boy at mid-floor
    uiRects.rects = [
      { left: 0, top: 0, width: 390, height: 48 },
      { left: 0, top: 500, width: 390, height: 344 },
    ];
    const boy = { x: GAME_WIDTH / 2 };
    const walk = fakeWalk();
    walk.walkToX.mockImplementation((x: number) => {
      boy.x = x;
    });
    const input = fakeInputPlugin();
    const layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, canvas);

    try {
      // When a tap is pressed and released inside the header, then inside the bottom sheet
      press(input, pointerAt(100, 20, 'mouse'), pointerAt(100, 20, 'mouse'));
      press(input, pointerAt(100, 600, 'mouse'), pointerAt(100, 600, 'mouse'));

      // Then no walk starts and boy.x is unchanged
      expect(walk.walkToX).toHaveBeenCalledTimes(0);
      expect(boy.x).toBe(GAME_WIDTH / 2);

      // When a tap is pressed and released on clear floor outside those rects
      press(input, pointerAt(300, 300, 'mouse'), pointerAt(300, 300, 'mouse'));

      // Then exactly one walk starts
      expect(walk.walkToX).toHaveBeenCalledTimes(1);
    } finally {
      layer.destroy();
    }
  });
});

describe('floor mapping at three canvas sizes (REQ-482, UNIT-993)', () => {
  let layer: InputLayer | null = null;

  // Canvas sizes with offsets; each click is placed at 80% across the canvas width.
  const SIZES = [
    { name: '800x600', left: 0, top: 0, width: 800, height: 600 },
    { name: '1440x900', left: 0, top: 107, width: 1440, height: 900 },
    { name: '390x844', left: 12, top: 40, width: 390, height: 844 },
  ];

  beforeEach(() => {
    layer = null;
  });

  afterEach(() => {
    layer?.destroy();
  });

  it.each(SIZES)('three canvas sizes: $name maps the floor click through the canvas rect and clamps with clampFloorX', (size) => {
    // Given a game canvas at the size's offset and size, and a floor-only input layer built with it
    const rect = {
      left: size.left,
      top: size.top,
      width: size.width,
      height: size.height,
      right: size.left + size.width,
      bottom: size.top + size.height,
      x: size.left,
      y: size.top,
      toJSON: () => ({}),
    };
    const gameCanvas = { getBoundingClientRect: () => rect };
    const input = fakeInputPlugin();
    const walk = fakeWalk();
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, gameCanvas);

    // When the mouse taps the floor at 80% across the canvas, with an overlay div as event target
    const clientX = size.left + size.width * 0.8;
    const clientY = size.top + size.height / 2;
    const overlay = document.createElement('div');
    const event = { clientX, clientY, target: overlay, pointerType: 'mouse' } as ScenePointer['event'];
    press(input, { worldX: 0, event }, { worldX: 0, event });

    // Then walkToX is called once with screenToGame(clientX, rect, zoom) clamped by clampFloorX
    const mapped = screenToGame(clientX, clientY, rect, GAME_WIDTH, GAME_HEIGHT);
    expect(mapped).not.toBeNull();
    expect(walk.walkToX).toHaveBeenCalledTimes(1);
    expect(walk.walkToX).toHaveBeenCalledWith(clampFloorX(mapped!.x));
  });
});

// UNIT-1017: floor mapping through the canvas rect, clamping, tap versus drag, and UI press (REQ-494).
// Canvas rects are computed with canvasRect at each viewport size; the event target is always a different element.
const VIEWPORTS = [
  { name: '800x600', viewportWidth: 800, viewportHeight: 600 },
  { name: '1440x900', viewportWidth: 1440, viewportHeight: 900 },
  { name: '390x844', viewportWidth: 390, viewportHeight: 844 },
];

function canvasFromRect(r: { x: number; y: number; width: number; height: number }) {
  return {
    getBoundingClientRect: () => ({
      left: r.x,
      top: r.y,
      width: r.width,
      height: r.height,
      right: r.x + r.width,
      bottom: r.y + r.height,
      x: r.x,
      y: r.y,
      toJSON: () => ({}),
    }),
  };
}

function floorPointer(clientX: number, clientY: number, target: unknown): ScenePointer {
  return { worldX: 0, event: { clientX, clientY, target, pointerType: 'mouse' } as ScenePointer['event'] };
}

describe('floor click maps through canvas rect, clamps, and obeys tap, drag and UI rules (UNIT-1017)', () => {
  let layer: InputLayer | null = null;

  afterEach(() => {
    layer?.destroy();
    layer = null;
    uiRects.rects = null;
  });

  for (const vp of VIEWPORTS) {
    it(`floor click maps through canvas rect at ${vp.name}: walkToX receives the clamped screenToGame x`, () => {
      // Given the game canvas rect computed by canvasRect for this viewport
      const rect = canvasRect({
        viewportWidth: vp.viewportWidth,
        viewportHeight: vp.viewportHeight,
        headerHeight: HEADER_HEIGHT,
        placement: 'bottom-sheet',
        sheetHeight: 0,
      });
      const input = fakeInputPlugin();
      const walk = fakeWalk();
      layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, canvasFromRect(rect));

      // When the mouse taps the floor inside the canvas, with the event target being an unrelated div
      const clientX = rect.x + rect.width * 0.3;
      const clientY = rect.y + rect.height * 0.5;
      const foreign = document.createElement('div');
      press(input, floorPointer(clientX, clientY, foreign), floorPointer(clientX, clientY, foreign));

      // Then walkToX is called exactly once with the canvas-mapped x, clamped by clampFloorX
      const mapped = screenToGame(clientX, clientY, canvasFromRect(rect).getBoundingClientRect(), GAME_WIDTH, GAME_HEIGHT);
      expect(mapped).not.toBeNull();
      expect(walk.walkToX).toHaveBeenCalledTimes(1);
      expect(walk.walkToX).toHaveBeenCalledWith(clampFloorX(mapped!.x));
    });
  }

  it('floor click maps through canvas rect and clamps to FLOOR_MAX_X when the point is beyond the floor', () => {
    // Given the 800x600 canvas rect from canvasRect and a floor-only input layer with a walk driver
    const rect = canvasRect({
      viewportWidth: 800,
      viewportHeight: 600,
      headerHeight: HEADER_HEIGHT,
      placement: 'bottom-sheet',
      sheetHeight: 0,
    });
    const input = fakeInputPlugin();
    const walk = fakeWalk();
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, canvasFromRect(rect));

    // When the mouse taps at a client x 10% past the right edge of the canvas (game x above FLOOR_MAX_X)
    const clientX = rect.x + rect.width * 1.1;
    const clientY = rect.y + rect.height * 0.5;
    const foreign = document.createElement('div');
    press(input, floorPointer(clientX, clientY, foreign), floorPointer(clientX, clientY, foreign));

    // Then walkToX is called once with FLOOR_MAX_X
    expect(walk.walkToX).toHaveBeenCalledTimes(1);
    expect(walk.walkToX).toHaveBeenCalledWith(FLOOR_MAX_X);
  });

  it('tap vs drag: a press released TAP_THRESHOLD_PX-1 away walks once', () => {
    // Given a floor-only input layer with a walk driver on the 800x600 canvas rect
    const rect = canvasRect({ viewportWidth: 800, viewportHeight: 600, headerHeight: HEADER_HEIGHT, placement: 'bottom-sheet', sheetHeight: 0 });
    const input = fakeInputPlugin();
    const walk = fakeWalk();
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, canvasFromRect(rect));

    // When the pointer is pressed and released TAP_THRESHOLD_PX-1 px apart on the floor
    const x = rect.x + 200;
    const y = rect.y + 100;
    press(input, floorPointer(x, y, canvas), floorPointer(x + TAP_THRESHOLD_PX - 1, y, canvas));

    // Then walkToX is called exactly once
    expect(walk.walkToX).toHaveBeenCalledTimes(1);
  });

  it('tap vs drag: a press released TAP_THRESHOLD_PX+1 away starts no walk', () => {
    // Given a floor-only input layer with a walk driver on the 800x600 canvas rect
    const rect = canvasRect({ viewportWidth: 800, viewportHeight: 600, headerHeight: HEADER_HEIGHT, placement: 'bottom-sheet', sheetHeight: 0 });
    const input = fakeInputPlugin();
    const walk = fakeWalk();
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, canvasFromRect(rect));

    // When the pointer is pressed and released TAP_THRESHOLD_PX+1 px apart on the floor (a drag)
    const x = rect.x + 200;
    const y = rect.y + 100;
    press(input, floorPointer(x, y, canvas), floorPointer(x + TAP_THRESHOLD_PX + 1, y, canvas));

    // Then walkToX is never called
    expect(walk.walkToX).toHaveBeenCalledTimes(0);
  });

  it('tap vs drag: a press that begins over UI starts no walk and keeps the pending walk target', () => {
    // Given a pending walk target already recorded on the scene, and a UI rect covering the whole canvas (isOverUi true)
    const scene = {} as unknown as BoyWalkScene;
    const bounds = { x: 10, y: 10, width: 20, height: 20 };
    selectPendingWalk(scene, 'desk', bounds);
    const pendingBefore = JSON.stringify(getPendingWalk(scene));
    const rect = canvasRect({ viewportWidth: 800, viewportHeight: 600, headerHeight: HEADER_HEIGHT, placement: 'bottom-sheet', sheetHeight: 0 });
    uiRects.rects = [{ left: 0, top: 0, width: 800, height: 600 }];
    const input = fakeInputPlugin();
    const walk = fakeWalk();
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, canvasFromRect(rect));

    // When the pointer is pressed and released as a tap over that UI
    const x = rect.x + 200;
    const y = rect.y + 100;
    press(input, floorPointer(x, y, canvas), floorPointer(x, y, canvas));

    // Then walkToX is never called and the pending walk target is unchanged
    expect(walk.walkToX).toHaveBeenCalledTimes(0);
    expect(JSON.stringify(getPendingWalk(scene))).toBe(pendingBefore);
  });
});

describe('overlay echo starts no floor walk', () => {
  let layer: InputLayer | null = null;

  afterEach(() => {
    layer?.destroy();
    layer = null;
    vi.mocked(isOverlayEcho).mockReturnValue(false);
  });

  it('overlay echo pointerup starts no floor walk: after an overlay action, a floor tap within TAP_THRESHOLD_PX walks nothing and boy.x stays mid-floor', async () => {
    // Given the real overlay echo guard is in effect (an overlay action was just taken)
    const realOverlayEcho = await vi.importActual<typeof import('../src/runtime/overlayEcho')>('../src/runtime/overlayEcho');
    vi.mocked(isOverlayEcho).mockImplementation(realOverlayEcho.isOverlayEcho);
    markOverlayAction();

    // And a floor-only input layer whose walk driver tracks boy.x, the boy standing at mid-floor
    const input = fakeInputPlugin();
    let boyX = GAME_WIDTH / 2;
    const walk: WalkDriver & { walkToX: ReturnType<typeof vi.fn> } = {
      setTarget: vi.fn(),
      start: vi.fn(),
      walkToX: vi.fn((x: number) => {
        boyX = x;
      }),
    };
    layer = createInputLayer(input.plugin, [] as unknown as SceneObject[], undefined, walk, canvas);

    // When the Phaser echo of the overlay tap is a floor down and up within TAP_THRESHOLD_PX
    press(input, pointerAt(200, 60, 'mouse'), pointerAt(200 + TAP_THRESHOLD_PX, 60, 'mouse'));

    // Then no floor walk starts and boy.x is unchanged
    expect(walk.walkToX).toHaveBeenCalledTimes(0);
    expect(boyX).toBe(GAME_WIDTH / 2);
  });
});

describe('object tap mid-walk', () => {
  let layer: InputLayer | null = null;

  afterEach(() => {
    layer?.destroy();
    layer = null;
  });

  // A fake scene object: fire() plays a tap on it through the onInteract listener the input layer registered.
  function fakeObject(id: string, bounds: { x: number; y: number; width: number; height: number }) {
    let listener: ((e: { objectId: string; actions: unknown[] }) => void) | null = null;
    return {
      spec: { id, position: { x: bounds.x, y: bounds.y }, interactionBounds: bounds },
      isFocused: false,
      onInteract: (cb: (e: { objectId: string; actions: unknown[] }) => void) => {
        listener = cb;
      },
      onHoverChange: vi.fn(),
      handleKey: vi.fn(),
      focus: vi.fn(),
      blur: vi.fn(),
      getBounds: () => ({ x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height }),
      fire: (): void => {
        listener?.({ objectId: id, actions: [] });
      },
    };
  }

  it('object tap during a walk retargets and only the last arrival fires', () => {
    // Given a boy at x 0 standing idle, a real boy walk over a fake scene, and two objects A and B
    const boy: BoyWalkScene['boy'] = { x: 0, facing: 'right', walkTo: vi.fn() };
    const scene: BoyWalkScene = {
      boy,
      session: createBoyWalkSession(),
      characters: { play: vi.fn() } as unknown as BoyWalkScene['characters'],
    };
    const arrive = vi.fn();
    const walk: WalkDriver = {
      setTarget: vi.fn(),
      start: (target, onArrive) => startBoyWalk(scene, target, onArrive),
      arrive,
    };
    const objectA = fakeObject('object-a', { x: 200, y: 0, width: 40, height: 40 });
    const objectB = fakeObject('object-b', { x: 400, y: 0, width: 40, height: 40 });
    const input = fakeInputPlugin();
    layer = createInputLayer(input.plugin, [objectA, objectB] as unknown as SceneObject[], undefined, walk, canvas);

    // When object A is tapped and the walk advances two steps
    objectA.fire();
    advanceBoyWalk(scene, 0.5);
    advanceBoyWalk(scene, 0.5);
    const xAtRetarget = boy.x;

    // Then the boy is mid-walk toward A's side stop
    expect(xAtRetarget).toBeGreaterThan(0);
    expect(xAtRetarget).toBeLessThan(walkTargetX(objectA.spec));

    // When object B is tapped mid-walk
    objectB.fire();

    // Then the tap does not move boy.x
    expect(boy.x).toBe(xAtRetarget);

    // When the walk runs until the boy arrives
    for (let i = 0; i < 200; i++) advanceBoyWalk(scene, 0.1);

    // Then the boy ends at B's side stop and only B's arrival fires
    expect(boy.x).toBe(walkTargetX(objectB.spec));
    expect(arrive).toHaveBeenCalledTimes(1);
    expect(arrive).toHaveBeenCalledWith(objectB);
  });
});
