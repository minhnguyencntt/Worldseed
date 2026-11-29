import { createElement } from 'react';
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PhaserHost } from '../src/components/PhaserHost';
import { collectUiRects, isOverUi, isTap, TAP_THRESHOLD_PX } from '../src/phaser/pointerGuard';
import { createInputLayer, type InputPlugin, type ScenePointer, type ScenePointerDown, type ScenePointerUp, type WalkDriver } from '../src/phaser/input';

// The session autosave is mocked at its boundary: the input layer is only checked for walks.
vi.mock('../src/runtime/sessionAutosave', () => ({ notifySession: vi.fn() }));

// Phaser is an external dependency: stubbed so importing the input layer does not load the real engine in jsdom.
vi.mock('phaser', () => ({ default: { AUTO: 0, Scale: { FIT: 3, CENTER_BOTH: 1 }, Game: class {}, Scene: class {} } }));

// The events bus is mocked at its boundary; the press-blocking path does not depend on its output.
vi.mock('../src/phaser/events', () => ({
  phaserToReact: { emit: vi.fn(), on: vi.fn(), off: vi.fn(), clear: vi.fn() },
}));

// A DOMRect-shaped object for stubbing getBoundingClientRect in jsdom.
function rectOf(left: number, top: number, width: number, height: number): DOMRect {
  return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) } as DOMRect;
}

// Appends an element with a fixed client rect to the document body and returns it.
function addStubbed(tag: string, rect: DOMRect, attrs: Record<string, string> = {}): HTMLElement {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  el.getBoundingClientRect = () => rect;
  document.body.appendChild(el);
  return el;
}

describe('isTap and isOverUi', () => {
  it('tap_within_threshold: a press that moves within TAP_THRESHOLD_PX counts as a tap', () => {
    // Given a pointer-down point and a pointer-up point exactly TAP_THRESHOLD_PX away
    const down = { x: 100, y: 100 };
    const up = { x: 100 + TAP_THRESHOLD_PX, y: 100 };

    // When the tap is checked
    // Then it is a tap, and a 30 px move is not
    expect(TAP_THRESHOLD_PX).toBe(10);
    expect(isTap(down, up)).toBe(true);
    expect(isTap(down, { x: 100, y: 100 })).toBe(true);
  });

  it('drag_beyond_threshold: a 30 px move is not a tap', () => {
    // Given a pointer-down point and a pointer-up point 30 px to the right
    const down = { x: 100, y: 100 };
    const up = { x: 130, y: 100 };

    // When the press is checked
    // Then it is not a tap
    expect(isTap(down, up)).toBe(false);
  });

  it('point_inside_header_rect_blocked: a point inside a header rect is over UI', () => {
    // Given a header rect at the top of the screen
    const header = { left: 0, top: 0, width: 480, height: 40 };

    // When a point inside the header is checked
    // Then it is over UI
    expect(isOverUi(200, 20, [header])).toBe(true);
  });

  it('point_outside_rects_allowed: a point outside every UI rect is not over UI', () => {
    // Given a header rect and a story panel rect
    const header = { left: 0, top: 0, width: 480, height: 40 };
    const panel = { left: 0, top: 200, width: 480, height: 70 };

    // When a point between the two rects is checked
    // Then it is not over UI
    expect(isOverUi(200, 120, [header, panel])).toBe(false);
  });
});

describe('collectUiRects ignores overlay root', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('collectUiRects ignores overlay root: only the four marked UI rects are returned, and the transparent full-canvas root is not', () => {
    // Given a 1120x630 canvas, a full-canvas transparent root without the data-ui-block mark,
    // and header, story panel, tabs and action menu elements marked data-ui-block
    addStubbed('canvas', rectOf(0, 0, 1120, 630));
    addStubbed('div', rectOf(0, 0, 1120, 630));
    addStubbed('header', rectOf(0, 0, 1120, 40), { 'data-ui-block': '' });
    addStubbed('section', rectOf(0, 470, 1120, 80), { 'data-ui-block': '' });
    addStubbed('nav', rectOf(0, 430, 1120, 30), { 'data-ui-block': '' });
    addStubbed('menu', rectOf(900, 200, 200, 120), { 'data-ui-block': '' });

    // When the UI rects are collected from the document
    const rects = collectUiRects(document);

    // Then exactly four rects are returned, and a point inside the header is over UI while open floor is not
    expect(rects).toHaveLength(4);
    expect(isOverUi(500, 20, rects)).toBe(true);
    expect(isOverUi(500, 300, rects)).toBe(false);
  });

  it('collectUiRects ignores overlay root: a marked root covering the whole canvas is excluded too', () => {
    // Given a 1120x630 canvas and a transparent root marked data-ui-block that covers the whole canvas
    addStubbed('canvas', rectOf(0, 0, 1120, 630));
    addStubbed('div', rectOf(0, 0, 1120, 630), { 'data-ui-block': '' });
    addStubbed('header', rectOf(0, 0, 1120, 40), { 'data-ui-block': '' });

    // When the UI rects are collected from the document
    const rects = collectUiRects(document);

    // Then only the header rect is returned, so open floor is not over UI
    expect(rects.map((r) => [r.left, r.top, r.width, r.height])).toEqual([[0, 0, 1120, 40]]);
    expect(isOverUi(500, 300, rects)).toBe(false);
  });
});

// A scene pointer at a client point, labelled as a mouse press.
function pointerAt(clientX: number, clientY: number): ScenePointer {
  return {
    worldX: clientX,
    event: { clientX, clientY, target: document.body, pointerType: 'mouse' } as ScenePointer['event'],
  };
}

// A fake input plugin that records the pointerdown and pointerup handlers so the test can fire them.
function fakeInputPlugin() {
  const handlers: { pointerdown: ScenePointerDown[]; pointerup: ScenePointerUp[] } = { pointerdown: [], pointerup: [] };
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
    press: (down: ScenePointer, up: ScenePointer) => {
      for (const fn of handlers.pointerdown) fn(down, []);
      for (const fn of handlers.pointerup) fn(up, []);
    },
  };
}

describe('press on UI starts no walk', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('press inside header, story panel, tabs or action menu rect starts no walk: each press is over UI and boy.x stays put', () => {
    // Given a 1120x630 canvas with a header, story panel, tabs and action menu marked data-ui-block
    addStubbed('canvas', rectOf(0, 0, 1120, 630));
    addStubbed('header', rectOf(0, 0, 1120, 40), { 'data-ui-block': '' });
    addStubbed('section', rectOf(0, 470, 1120, 80), { 'data-ui-block': '' });
    addStubbed('nav', rectOf(0, 430, 1120, 30), { 'data-ui-block': '' });
    addStubbed('menu', rectOf(900, 200, 200, 120), { 'data-ui-block': '' });
    const rects = collectUiRects(document);

    // And a boy at x 100 and a floor input layer whose walk driver moves the boy to any x it is given
    const boy = { x: 100 };
    const walk: WalkDriver & { walkToX: ReturnType<typeof vi.fn> } = {
      setTarget: vi.fn(),
      start: vi.fn(),
      walkToX: vi.fn((x: number) => {
        boy.x = x;
      }),
    };
    const input = fakeInputPlugin();
    const layer = createInputLayer(input.plugin, [], undefined, walk);

    // The press points, one inside each UI rect
    const presses: Array<[string, number, number]> = [
      ['header', 500, 20],
      ['story panel', 500, 500],
      ['tabs', 500, 440],
      ['action menu', 950, 260],
    ];

    try {
      for (const [name, x, y] of presses) {
        // When a tap is pressed and released inside that UI rect
        input.press(pointerAt(x, y), pointerAt(x, y));

        // Then the point is over UI, and the input layer starts no walk and leaves boy.x unchanged
        expect(isOverUi(x, y, rects), name).toBe(true);
        expect(walk.walkToX, name).toHaveBeenCalledTimes(0);
        expect(boy.x, name).toBe(100);
      }
    } finally {
      layer.destroy();
    }
  });
});

describe('isOverUi uses live DOM rects', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('isOverUi uses live DOM rects: a point inside each rect from collectUiRects is over UI, and a point just below it is not', () => {
    // Given a 1120x630 canvas with header, story panel, tabs and action menu elements marked data-ui-block
    addStubbed('canvas', rectOf(0, 0, 1120, 630));
    addStubbed('header', rectOf(0, 0, 1120, 40), { 'data-ui-block': '' });
    addStubbed('section', rectOf(0, 470, 1120, 80), { 'data-ui-block': '' });
    addStubbed('nav', rectOf(0, 430, 1120, 30), { 'data-ui-block': '' });
    addStubbed('menu', rectOf(900, 200, 200, 120), { 'data-ui-block': '' });

    // When the UI rects are collected from the live document
    const rects = collectUiRects(document);

    // Then each element's inside point is over UI, and the point one pixel below its bottom edge is not
    const cases: Array<[string, number, number, number, number]> = [
      // name, inside x, inside y, outside x, outside y
      ['header', 500, 20, 500, 41],
      ['tabs', 500, 445, 500, 461],
      ['story panel', 500, 510, 500, 551],
      ['action menu', 1000, 260, 1000, 321],
    ];
    expect(rects).toHaveLength(4);
    for (const [name, x, y, ox, oy] of cases) {
      expect(isOverUi(x, y, rects), `${name} inside`).toBe(true);
      expect(isOverUi(ox, oy, rects), `${name} outside`).toBe(false);
    }
  });
});

describe('collectUiRects reads the current layout', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('collectUiRects reads current layout: a second call after the header moves returns its new rect', () => {
    // Given a canvas and a header marked data-ui-block whose rect is mocked as 0,0 1120x40
    addStubbed('canvas', rectOf(0, 0, 1120, 630));
    let headerRect = rectOf(0, 0, 1120, 40);
    const header = addStubbed('header', headerRect, { 'data-ui-block': '' });
    header.getBoundingClientRect = () => headerRect;

    // When the UI rects are collected once, then the header layout changes and they are collected again
    const first = collectUiRects(document);
    headerRect = rectOf(0, 100, 1120, 60);
    const second = collectUiRects(document);

    // Then the first call returns the original header rect and the second call returns the new one
    expect(first.map((r) => [r.left, r.top, r.width, r.height])).toEqual([[0, 0, 1120, 40]]);
    expect(second.map((r) => [r.left, r.top, r.width, r.height])).toEqual([[0, 100, 1120, 60]]);
  });
});

describe('isOverUi with a full-canvas overlay', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('isOverUi ignores a full-canvas overlay and still blocks the header rect', () => {
    // Given a 1120x630 canvas at offset (0, 107), a header and a story panel marked data-ui-block,
    // and a full-size overlay marked data-ui-block covering the canvas
    addStubbed('canvas', rectOf(0, 107, 1120, 630));
    addStubbed('div', rectOf(0, 107, 1120, 630), { 'data-ui-block': '' });
    addStubbed('header', rectOf(0, 107, 1120, 40), { 'data-ui-block': '' });
    addStubbed('section', rectOf(0, 500, 1120, 80), { 'data-ui-block': '' });

    // When the UI rects are collected from the document
    const rects = collectUiRects(document);

    // Then the open floor point 900,600 is not over UI, and a point inside the header is over UI
    expect(isOverUi(900, 600, rects)).toBe(false);
    expect(isOverUi(500, 120, rects)).toBe(true);
  });
});

describe('isTap threshold', () => {
  it('isTap is false past TAP_THRESHOLD_PX and true within it: a 2 px move is a tap, and a move of TAP_THRESHOLD_PX + 1 is not', () => {
    // Given a pointer-down point at (100, 100)
    const down = { x: 100, y: 100 };

    // When a 2 px move and a move of TAP_THRESHOLD_PX + 1 px are checked
    // Then the 2 px move is a tap and the TAP_THRESHOLD_PX + 1 move is not
    expect(isTap(down, { x: 102, y: 100 })).toBe(true);
    expect(isTap(down, { x: 100 + TAP_THRESHOLD_PX + 1, y: 100 })).toBe(false);
  });
});

describe('floor tap, drag and UI press on the live layout', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  // A 390x844 layout: header, a bottom-sheet story panel, tabs and an action menu, all marked data-ui-block.
  function bottomSheetLayout(): void {
    addStubbed('canvas', rectOf(0, 0, 390, 844));
    addStubbed('header', rectOf(0, 0, 390, 48), { 'data-ui-block': '' });
    addStubbed('section', rectOf(0, 500, 390, 344), { 'data-ui-block': '' });
    addStubbed('nav', rectOf(0, 460, 390, 40), { 'data-ui-block': '' });
    addStubbed('menu', rectOf(200, 300, 180, 100), { 'data-ui-block': '' });
  }

  it('tap starts one walk, drag none: a tap on open floor starts exactly one walk and a drag from it starts none', () => {
    // Given the 390x844 layout and a boy at x 100 with a floor input layer whose walk driver moves the boy
    bottomSheetLayout();
    const boy = { x: 100 };
    const walk: WalkDriver & { walkToX: ReturnType<typeof vi.fn> } = {
      setTarget: vi.fn(),
      start: vi.fn(),
      walkToX: vi.fn((x: number) => {
        boy.x = x;
      }),
    };
    const input = fakeInputPlugin();
    const layer = createInputLayer(input.plugin, [], undefined, walk, { getBoundingClientRect: () => rectOf(0, 0, 390, 844) });

    try {
      // When the floor is tapped at 100,300 (press and release at the same point)
      input.press(pointerAt(100, 300), pointerAt(100, 300));

      // Then exactly one walk starts and the boy moves
      expect(walk.walkToX).toHaveBeenCalledTimes(1);
      expect(boy.x).not.toBe(100);

      // When the same floor point is pressed and dragged 30 px to the right
      input.press(pointerAt(100, 300), pointerAt(130, 300));

      // Then no further walk starts
      expect(walk.walkToX).toHaveBeenCalledTimes(1);
    } finally {
      layer.destroy();
    }
  });

  it('press inside UI rect starts no walk: presses in the header, bottom sheet, tabs and action menu leave boy.x unchanged', () => {
    // Given the 390x844 layout and a boy at x 100 with a floor input layer whose walk driver moves the boy
    bottomSheetLayout();
    const rects = collectUiRects(document);
    const boy = { x: 100 };
    const walk: WalkDriver & { walkToX: ReturnType<typeof vi.fn> } = {
      setTarget: vi.fn(),
      start: vi.fn(),
      walkToX: vi.fn((x: number) => {
        boy.x = x;
      }),
    };
    const input = fakeInputPlugin();
    const layer = createInputLayer(input.plugin, [], undefined, walk, { getBoundingClientRect: () => rectOf(0, 0, 390, 844) });

    const presses: Array<[string, number, number]> = [
      ['header', 100, 20],
      ['bottom sheet', 100, 600],
      ['tabs', 100, 480],
      ['action menu', 250, 350],
    ];

    try {
      for (const [name, x, y] of presses) {
        // When a tap is pressed and released inside that UI rect
        input.press(pointerAt(x, y), pointerAt(x, y));

        // Then the point is over UI, and no walk starts and boy.x stays at 100
        expect(isOverUi(x, y, rects), name).toBe(true);
        expect(walk.walkToX, name).toHaveBeenCalledTimes(0);
        expect(boy.x, name).toBe(100);
      }
    } finally {
      layer.destroy();
    }
  });
});

const { createGameMock } = vi.hoisted(() => ({
  createGameMock: vi.fn(() => ({ destroy: vi.fn(), scale: { refresh: vi.fn(), setZoom: vi.fn() } })),
}));
vi.mock('../src/phaser/createGame', () => ({ createGame: createGameMock }));
vi.mock('../src/theme/loadFonts', () => ({ loadFonts: vi.fn(() => Promise.resolve()) }));
vi.mock('../src/components/ui/Frame', async () => {
  const { createElement: h } = await import('react');
  return { Frame: ({ children }: { children?: unknown }) => h('div', { 'data-testid': 'room-frame' }, children as never) };
});

describe('pointer guard works with a game created by the host', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('pointer guard works with a game created by the host', async () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
    createGameMock.mockClear();
    render(createElement(PhaserHost));
    await waitFor(() => expect(createGameMock).toHaveBeenCalledTimes(1));

    const block = addStubbed('div', rectOf(0, 0, 100, 50), { 'data-ui-block': '' });
    expect(block.isConnected).toBe(true);

    const from = { x: 50, y: 50 };
    expect(TAP_THRESHOLD_PX).toBe(10);
    expect(isTap(from, { x: 50 + 9, y: 50 })).toBe(true);
    expect(isTap(from, { x: 50 + 11, y: 50 })).toBe(false);
    const rects = collectUiRects(document);
    expect(rects.some((r) => r.left === 0 && r.top === 0 && r.width === 100 && r.height === 50)).toBe(true);
    expect(isOverUi(50, 25, rects)).toBe(true);
    expect(isOverUi(50, 120, rects)).toBe(false);
    expect(createGameMock).toHaveBeenCalledTimes(1);
  });
});
