import { createElement } from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SceneObject } from '@game/entities/SceneObject';
import { ObjectOverlay } from '../src/components/ObjectOverlay';
import { createInputLayer, type InputPlugin, type ScenePointerDown, type WalkDriver } from '../src/phaser/input';
import { phaserToReact } from '../src/phaser/events';
import { play } from '../src/runtime/sfx';
import { sceneSpec } from '../src/runtime/content';
import { useGameStore } from '../src/store/gameStore';
import { useUiStore } from '../src/store/uiStore';
import type { CanvasLayout } from '../src/lib/anchor';
import { createFakeWalk } from './helpers/fakeWalk';

// The sound effect module is the external boundary: every play() call the product makes is recorded here.
vi.mock('../src/runtime/sfx', () => ({ play: vi.fn() }));

const playMock = vi.mocked(play);

function playedIds(): string[] {
  return playMock.mock.calls.map((c) => c[0] as string);
}

function countOf(id: string): number {
  return playedIds().filter((p) => p === id).length;
}

const FRAME_MS = 1000 / 60;
const WALK_TARGET_X = 1000;

describe('step sounds', () => {
  beforeEach(() => {
    playMock.mockClear();
    useUiStore.setState({ soundEnabled: true });
  });

  afterEach(() => {
    useUiStore.setState({ soundEnabled: true });
  });

  // Given the boy at x 0 walking right toward a far target through the real advanceBoyWalk mover
  it('advanceBoyWalk plays step-a then step-b alternately, once per step', () => {
    const walk = createFakeWalk(0, () => {});
    walk.setTarget(WALK_TARGET_X);

    // When the walk is advanced frame by frame until three step sounds have played (bounded by a frame cap)
    for (let i = 0; i < 2000 && playMock.mock.calls.length < 3; i++) {
      walk.update(FRAME_MS);
    }

    // Then exactly three step sounds play, alternating a, b, a
    expect(playMock.mock.calls.map((c) => c[0])).toEqual(['step-a', 'step-b', 'step-a']);
  });

  it('advanceBoyWalk plays no step sound when soundEnabled is false', () => {
    useUiStore.setState({ soundEnabled: false });
    const walk = createFakeWalk(0, () => {});
    walk.setTarget(WALK_TARGET_X);

    for (let i = 0; i < 2000; i++) walk.update(FRAME_MS);

    expect(playMock).not.toHaveBeenCalled();
  });
});

// Fake SceneObject for the input layer: only the members input.ts touches. The test can
// click it or hover it the way Phaser would.
interface FakeObject {
  spec: { id: string; position: { x: number } };
  isFocused: boolean;
  focus: () => void;
  blur: () => void;
  handleKey: ReturnType<typeof vi.fn>;
  getBounds: () => { x: number; y: number; width: number; height: number };
  onInteract: (fn: () => void) => void;
  onHoverChange: (fn: (e: { objectId: string; over: boolean }) => void) => void;
  click: () => void;
  hover: (over: boolean) => void;
}

function fakeObject(id: string, x: number): FakeObject {
  let interact: (() => void) | null = null;
  let hoverChange: ((e: { objectId: string; over: boolean }) => void) | null = null;
  const obj: FakeObject = {
    spec: { id, position: { x } },
    isFocused: false,
    focus: () => {
      obj.isFocused = true;
    },
    blur: () => {
      obj.isFocused = false;
    },
    handleKey: vi.fn(),
    getBounds: () => ({ x, y: 0, width: 10, height: 10 }),
    onInteract: (fn) => {
      interact = fn;
    },
    onHoverChange: (fn) => {
      hoverChange = fn;
    },
    click: () => {
      if (!interact) throw new Error(`object ${id} has no interact listener`);
      interact();
    },
    hover: (over: boolean) => {
      if (!hoverChange) throw new Error(`object ${id} has no hover listener`);
      hoverChange({ objectId: id, over });
    },
  };
  return obj;
}

// Scene input plugin that records the pointerdown handler the input layer registers, so a floor click can be emitted.
function fakeInputPlugin() {
  const on = vi.fn();
  const off = vi.fn();
  const input: InputPlugin = {
    keyboard: { on: vi.fn(), off: vi.fn() },
    on: on as unknown as InputPlugin['on'],
    off: off as unknown as InputPlugin['off'],
  };
  const pointerDown = (): ScenePointerDown => {
    const registration = on.mock.calls.find((c) => c[0] === 'pointerdown');
    if (!registration) throw new Error('input layer did not register a pointerdown handler');
    return registration[1] as ScenePointerDown;
  };
  return { input, pointerDown };
}

function fakeWalkDriver() {
  const driver: WalkDriver = {
    select: vi.fn(),
    setTarget: vi.fn(),
    walkToX: vi.fn(),
    start: vi.fn(),
    arrive: vi.fn(),
  };
  return driver;
}

describe('input sounds', () => {
  beforeEach(() => {
    playMock.mockClear();
    useUiStore.setState({ soundEnabled: true });
  });

  afterEach(() => {
    useUiStore.setState({ soundEnabled: true });
  });

  it('plays hover once per newly hovered object, not once per hover event on the same object', () => {
    // Given two objects A and B and an input layer over them
    const a = fakeObject('A', 120);
    const b = fakeObject('B', 300);
    const { input } = fakeInputPlugin();
    const layer = createInputLayer(input, [a, b] as unknown as SceneObject[], { scrollX: 0, scrollY: 0 }, fakeWalkDriver());
    try {
      // When the hover cue fires twice for A and once for B
      a.hover(true);
      a.hover(true);
      b.hover(true);

      // Then the hover sound plays twice: once for A and once for B
      expect(countOf('hover')).toBe(2);
    } finally {
      layer.destroy();
    }
  });

  it('plays click once for an object click', () => {
    const a = fakeObject('A', 120);
    const { input } = fakeInputPlugin();
    const layer = createInputLayer(input, [a] as unknown as SceneObject[], { scrollX: 0, scrollY: 0 }, fakeWalkDriver());
    try {
      // When the object is clicked
      a.click();

      // Then click plays exactly once
      expect(countOf('click')).toBe(1);
    } finally {
      layer.destroy();
    }
  });

  it('plays click once for a floor click and walks the boy to the pointer x', () => {
    const a = fakeObject('A', 120);
    const { input, pointerDown } = fakeInputPlugin();
    const walk = fakeWalkDriver();
    const layer = createInputLayer(input, [a] as unknown as SceneObject[], { scrollX: 0, scrollY: 0 }, walk);
    try {
      // When the floor is pressed at world x 150 with no object under the pointer
      pointerDown()({ worldX: 150 }, []);

      // Then click plays exactly once and the boy walks to x 150
      expect(countOf('click')).toBe(1);
      expect(walk.walkToX).toHaveBeenCalledWith(150);
    } finally {
      layer.destroy();
    }
  });

  it('plays no hover, object click or floor click sound when soundEnabled is false', () => {
    useUiStore.setState({ soundEnabled: false });
    const a = fakeObject('A', 120);
    const { input, pointerDown } = fakeInputPlugin();
    const layer = createInputLayer(input, [a] as unknown as SceneObject[], { scrollX: 0, scrollY: 0 }, fakeWalkDriver());
    try {
      // When the object is hovered, the object is clicked and the floor is clicked
      a.hover(true);
      a.click();
      pointerDown()({ worldX: 150 }, []);

      // Then no sound plays at all
      expect(playMock).not.toHaveBeenCalled();
    } finally {
      layer.destroy();
    }
  });
});

const START_LAYOUT: CanvasLayout = { left: 0, top: 0, zoom: 1, dpr: 1 };
// The overlay reads its object from the bundled bedroom spec: the first object there is the focus target.
const firstId = sceneSpec.objects[0].id;

describe('menu sounds', () => {
  beforeEach(() => {
    playMock.mockClear();
    useUiStore.setState({ soundEnabled: true, canvasLayout: START_LAYOUT });
    useGameStore.getState().hydrate();
    useGameStore.getState().setFocusedObject(null);
  });

  // Vitest runs without globals, so RTL does not clean up on its own; unmount between tests.
  afterEach(() => {
    cleanup();
    useGameStore.getState().setFocusedObject(null);
    useUiStore.setState({ soundEnabled: true, canvasLayout: undefined });
  });

  it('plays menu-open once when the object menu opens and menu-close once when it closes with Escape', () => {
    // Given the object overlay is rendered with no object active
    const { container } = render(createElement(ObjectOverlay));

    // When the pointer hovers the first object, which opens its menu
    act(() => {
      phaserToReact.emit('objectHover', { id: firstId, bounds: { x: 90, y: 35, width: 64, height: 48 } });
    });
    const openCount = countOf('menu-open');

    // And Escape is pressed inside the open menu, which closes it
    const panel = container.querySelector<HTMLElement>('[data-testid="object-actions"]');
    expect(panel).not.toBeNull();
    fireEvent.keyDown(panel!, { key: 'Escape' });

    // Then menu-open plays once on opening and menu-close plays once on closing
    expect(openCount).toBe(1);
    expect(countOf('menu-close')).toBe(1);
  });

  it('plays no menu-open or menu-close sound when soundEnabled is false', () => {
    useUiStore.setState({ soundEnabled: false });
    const { container } = render(createElement(ObjectOverlay));

    act(() => {
      phaserToReact.emit('objectHover', { id: firstId, bounds: { x: 90, y: 35, width: 64, height: 48 } });
    });
    const panel = container.querySelector<HTMLElement>('[data-testid="object-actions"]');
    expect(panel).not.toBeNull();
    fireEvent.keyDown(panel!, { key: 'Escape' });

    expect(playMock).not.toHaveBeenCalled();
  });
});
