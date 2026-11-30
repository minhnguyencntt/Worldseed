import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectOverlay } from '../src/components/ObjectOverlay';
import { HeaderOverlay } from '../src/components/HeaderOverlay';
import { StoryPanel } from '../src/components/StoryPanel';
import { GameTabs } from '../src/components/GameTabs';
import { roundFixture } from './fixtures/api';
import { actionGroupRect, type CanvasLayout } from '../src/lib/anchor';
import { labelAnchor, type Rect } from '../src/ui-layout/labelAnchor';
import * as labelAnchorModule from '../src/ui-layout/labelAnchor';
import { phaserToReact } from '../src/phaser/events';
import { ROOM_W, ROOM_H, ROOM_OBJECT_SIZES, spriteBounds } from '../src/layout/roomLayout';
import { sceneSpec } from '../src/runtime/content';
import { useGameStore } from '../src/store/gameStore';
import { useUiStore } from '../src/store/uiStore';
import { createInputLayer, type InputPlugin, type WalkDriver } from '../src/phaser/input';
import type { SceneObject } from '@game/entities/SceneObject';

// Phaser is an external dependency: stubbed so importing the input layer does not load the real engine in jsdom.
vi.mock('phaser', () => ({ default: {} }));

// The overlay reads everything from the stores and the event bus, so it is rendered without props.
// The object under test is the first object in the bundled bedroom spec (`bed`).
const firstSpec = sceneSpec.objects[0];
const firstId = firstSpec.id;
const OBJECT_BOUNDS = { x: 90, y: 35, width: 64, height: 48 };

const START_LAYOUT: CanvasLayout = { left: 0, top: 0, zoom: 1, dpr: 1 };
const MOVED_LAYOUT: CanvasLayout = { left: 50, top: 10, zoom: 2, dpr: 1 };

// jsdom reports 0 for offsetWidth/offsetHeight, so the overlay would measure a 0x0 label.
// The label size is stubbed so labelAnchor and the disjointness check work on a real rectangle.
const LABEL_SIZE = { width: 120, height: 20 };
const ACTION_GROUP_SIZE = { width: 200, height: 40 };

// Strict overlap test: rectangles that only share an edge do not intersect.
function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

function plaque(container: HTMLElement) {
  return container.querySelector<HTMLElement>('[data-frame="plaque"]');
}

function actionPanel(container: HTMLElement) {
  return container.querySelector<HTMLElement>('[data-testid="object-actions"]');
}

vi.mock('../src/ui-layout/labelAnchor', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/ui-layout/labelAnchor')>();
  return { ...actual, labelAnchor: vi.fn(actual.labelAnchor) };
});

// Only the action runner is spied on, the real implementation still runs, so the bridge is exercised end to end.
vi.mock('../src/runtime/objectActions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/runtime/objectActions')>();
  return { ...actual, performObjectAction: vi.fn(actual.performObjectAction) };
});

import { performObjectAction } from '../src/runtime/objectActions';

// The sound manager is a fake: play is a spy, so the test can count the inspect sound requests.
vi.mock('../src/runtime/sfx', () => ({ play: vi.fn() }));

import { play } from '../src/runtime/sfx';

describe('object and menu button press start no floor walk', () => {
  const SHELF = sceneSpec.objects.find((o) => o.id === 'bookshelf')!;
  const inspect = SHELF.actions.find((a) => a.id === 'inspect')!;

  beforeEach(() => {
    useGameStore.getState().hydrate();
    useGameStore.getState().setFocusedObject(null);
    useUiStore.setState({ canvasLayout: START_LAYOUT });
    vi.mocked(performObjectAction).mockClear();
  });

  // Vitest runs without globals, so RTL does not clean up on its own; unmount between tests so queries see one overlay.
  afterEach(() => {
    cleanup();
    useGameStore.getState().setFocusedObject(null);
    useUiStore.setState({ canvasLayout: undefined });
  });

  it('object and menu button press start no floor walk: the object click area starts its walk, Inspect runs once, and no floor walk starts', async () => {
    const user = userEvent.setup();
    // Given the bookshelf scene object whose click area starts the boy's walk to it, the overlay rendered,
    // and a floor walk driver whose walk to the object arrives at once and emits objectClick as the scene does
    let onClickArea: (() => void) | undefined;
    const shelf = {
      spec: SHELF,
      onInteract: vi.fn((fn: () => void) => {
        onClickArea = fn;
      }),
      onHoverChange: vi.fn(),
      handleKey: vi.fn(),
      isFocused: false,
      focus: vi.fn(),
      blur: vi.fn(),
      getBounds: () => ({ x: OBJECT_BOUNDS.x, y: OBJECT_BOUNDS.y, width: OBJECT_BOUNDS.width, height: OBJECT_BOUNDS.height }),
    } as unknown as SceneObject;
    const walk: WalkDriver & { walkToX: ReturnType<typeof vi.fn> } = {
      select: vi.fn(),
      setTarget: vi.fn(),
      start: vi.fn((_target: SceneObject, onArrive: () => void) => onArrive()),
      arrive: vi.fn((target: SceneObject) => {
        phaserToReact.emit('objectClick', { id: target.spec.id, bounds: OBJECT_BOUNDS });
      }),
      walkToX: vi.fn(),
    };
    const layer = createInputLayer({ keyboard: null } as unknown as InputPlugin, [shelf], undefined, walk);
    const { container } = render(<ObjectOverlay />);

    try {
      // When the object's click area is pressed
      act(() => {
        onClickArea?.();
      });

      // Then the boy walks to the object, the menu opens on arrival, and no floor walk starts
      expect(walk.start).toHaveBeenCalledTimes(1);
      expect(vi.mocked(walk.start).mock.calls[0][0]).toBe(shelf);
      expect(container.querySelector('[data-testid="object-actions"]')).not.toBeNull();
      expect(walk.walkToX).toHaveBeenCalledTimes(0);

      // When the Inspect button of the open menu is clicked
      await user.click(screen.getByRole('button', { name: `${inspect.label} ${SHELF.name}` }));

      // Then the action runs once and still no floor walk starts
      expect(performObjectAction).toHaveBeenCalledTimes(1);
      expect(performObjectAction).toHaveBeenCalledWith('bookshelf', 'inspect');
      expect(walk.walkToX).toHaveBeenCalledTimes(0);
    } finally {
      layer.destroy();
    }
  });
});

describe('ObjectOverlay driven by events and stores', () => {
  let offsetWidthSpy: ReturnType<typeof vi.spyOn>;
  let offsetHeightSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    useGameStore.getState().hydrate();
    useGameStore.getState().setFocusedObject(null);
    useUiStore.setState({ canvasLayout: START_LAYOUT });
    offsetWidthSpy = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(LABEL_SIZE.width);
    offsetHeightSpy = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(LABEL_SIZE.height);
  });

  // Vitest runs without globals, so RTL does not clean up on its own; unmount between tests so queries see one overlay.
  afterEach(() => {
    cleanup();
    offsetWidthSpy.mockRestore();
    offsetHeightSpy.mockRestore();
    useGameStore.getState().setFocusedObject(null);
    useUiStore.setState({ canvasLayout: undefined });
  });

  it('Given a hovered object, when the overlay renders, then its plaque is 32px wide', () => {
    const { container } = render(<ObjectOverlay />);

    act(() => {
      phaserToReact.emit('objectHover', { id: firstId, bounds: OBJECT_BOUNDS });
    });

    expect(plaque(container)!.style.width).toBe('32px');
  });

  it('shows the uppercased object name on the plaque after a hover event', () => {
    const { container } = render(<ObjectOverlay />);

    act(() => {
      phaserToReact.emit('objectHover', { id: firstId, bounds: OBJECT_BOUNDS });
    });

    expect(plaque(container)?.textContent).toBe(firstSpec.name.toUpperCase());
  });

  it('renders one upper-case button per action of the object, in order', () => {
    render(<ObjectOverlay />);

    act(() => {
      phaserToReact.emit('objectHover', { id: firstId, bounds: OBJECT_BOUNDS });
    });

    const labels = firstSpec.actions.map((a) => a.label.toUpperCase());
    expect(labels.length).toBeGreaterThan(0);
    expect(within(screen.getByTestId('object-actions')).getAllByRole('button').map((b) => b.textContent)).toEqual(labels);
  });

  it('menuClose clears click selection', () => {
    const { container } = render(<ObjectOverlay />);
    act(() => {
      phaserToReact.emit('objectClick', { id: firstId, bounds: OBJECT_BOUNDS });
    });
    expect(plaque(container)).not.toBeNull();

    act(() => {
      phaserToReact.emit('menuClose', {});
    });

    expect(plaque(container)).toBeNull();
    expect(actionPanel(container)).toBeNull();
  });

  it('store focus shows overlay', () => {
    const { container } = render(<ObjectOverlay />);

    act(() => {
      useGameStore.getState().setFocusedObject(firstId);
    });

    expect(plaque(container)?.textContent).toBe(firstSpec.name.toUpperCase());
  });

  it('renders nothing when no object is hovered, clicked or focused', () => {
    const { container } = render(<ObjectOverlay />);

    expect(plaque(container)).toBeNull();
    expect(actionPanel(container)).toBeNull();
  });

  it('renders nothing when the canvas layout is missing', () => {
    act(() => {
      useUiStore.setState({ canvasLayout: undefined });
    });
    const { container } = render(<ObjectOverlay />);

    act(() => {
      phaserToReact.emit('objectHover', { id: firstId, bounds: OBJECT_BOUNDS });
    });

    expect(container).toBeEmptyDOMElement();
  });

  it('clicking an action runs performObjectAction with the object and action ids', async () => {
    const user = userEvent.setup();
    render(<ObjectOverlay />);
    act(() => {
      phaserToReact.emit('objectHover', { id: firstId, bounds: OBJECT_BOUNDS });
    });

    const action = firstSpec.actions[0];
    await user.click(screen.getByRole('button', { name: `${action.label} ${firstSpec.name}` }));

    expect(performObjectAction).toHaveBeenCalledWith(firstId, action.id);
  });
});

// The bookshelf offers inspect, push, search and leave in the bundled bedroom, so one focused object covers all four picks.
const BOOKSHELF_ID = 'bookshelf';
const bookshelfSpec = sceneSpec.objects.find((o) => o.id === BOOKSHELF_ID)!;

describe('ObjectOverlay one pick runs one action', () => {
  beforeEach(() => {
    useGameStore.getState().hydrate();
    useGameStore.getState().setFocusedObject(null);
    useUiStore.setState({ canvasLayout: START_LAYOUT, soundEnabled: true });
    vi.mocked(performObjectAction).mockClear();
    vi.mocked(play).mockClear();
  });

  afterEach(() => {
    cleanup();
    useGameStore.getState().setFocusedObject(null);
    useUiStore.setState({ canvasLayout: undefined });
  });

  function renderBookshelfMenu() {
    render(<ObjectOverlay />);
    act(() => {
      phaserToReact.emit('objectClick', { id: BOOKSHELF_ID, bounds: OBJECT_BOUNDS });
    });
  }

  function actionButton(actionId: string) {
    const action = bookshelfSpec.actions.find((a) => a.id === actionId)!;
    return screen.getByRole('button', { name: `${action.label} ${bookshelfSpec.name}` });
  }

  it('clicking Inspect once runs performObjectAction once with inspect and plays one inspect sound', async () => {
    const user = userEvent.setup();
    renderBookshelfMenu();

    await user.click(actionButton('inspect'));

    expect(performObjectAction).toHaveBeenCalledTimes(1);
    expect(performObjectAction).toHaveBeenCalledWith(BOOKSHELF_ID, 'inspect');
    expect(vi.mocked(play).mock.calls.filter(([id]) => id === 'inspect')).toHaveLength(1);
  });

  it.each(['push', 'search', 'leave'])('clicking %s once runs performObjectAction once with that id and no inspect call', async (actionId) => {
    const user = userEvent.setup();
    renderBookshelfMenu();

    await user.click(actionButton(actionId));

    expect(performObjectAction).toHaveBeenCalledTimes(1);
    expect(performObjectAction).toHaveBeenCalledWith(BOOKSHELF_ID, actionId);
    expect(vi.mocked(performObjectAction).mock.calls.filter(([, id]) => id === 'inspect')).toHaveLength(0);
  });
});

describe('ObjectOverlay menu wrapper clamp', () => {
  const RECT_LAYOUT: CanvasLayout = { left: 30, top: 20, zoom: 2, dpr: 1 };

  beforeEach(() => {
    useGameStore.getState().hydrate();
    useGameStore.getState().setFocusedObject(null);
    useUiStore.setState({ canvasLayout: RECT_LAYOUT });
  });

  afterEach(async () => {
    cleanup();
    const actual = await vi.importActual<typeof import('../src/ui-layout/labelAnchor')>('../src/ui-layout/labelAnchor');
    vi.mocked(labelAnchorModule.labelAnchor).mockImplementation(actual.labelAnchor);
    useGameStore.getState().setFocusedObject(null);
    useUiStore.setState({ canvasLayout: undefined });
  });

  it('clamps the menu wrapper inside the canvas rect when the anchor lies outside it', () => {
    const rect = { x: RECT_LAYOUT.left, y: RECT_LAYOUT.top };
    const zoom = RECT_LAYOUT.zoom;
    // Given a label anchor far beyond the right and bottom edge of the room rect
    vi.mocked(labelAnchorModule.labelAnchor).mockReturnValue({
      x: rect.x + ROOM_W * zoom + 500,
      y: rect.y + ROOM_H * zoom + 500,
    } as ReturnType<typeof labelAnchor>);

    // When the bookshelf menu opens
    const { container } = render(<ObjectOverlay />);
    act(() => {
      phaserToReact.emit('objectClick', { id: BOOKSHELF_ID, bounds: OBJECT_BOUNDS });
    });

    // Then the wrapper left/top stay inside the room rect
    const wrapper = actionPanel(container)!;
    expect(wrapper).not.toBeNull();
    expect(parseFloat(wrapper.style.left)).toBeGreaterThanOrEqual(rect.x);
    expect(parseFloat(wrapper.style.left)).toBeLessThanOrEqual(rect.x + ROOM_W * zoom);
    expect(parseFloat(wrapper.style.top)).toBeGreaterThanOrEqual(rect.y);
    expect(parseFloat(wrapper.style.top)).toBeLessThanOrEqual(rect.y + ROOM_H * zoom);
  });
});

// REQ-453: the four UI roots carry data-ui-block so collectUiRects can find them and presses on them start no walk.
describe('UI roots expose data-ui-block', () => {
  beforeEach(() => {
    useGameStore.getState().hydrate();
    useGameStore.getState().setFocusedObject(null);
    useUiStore.setState({ canvasLayout: START_LAYOUT });
  });

  afterEach(() => {
    cleanup();
    useGameStore.getState().setFocusedObject(null);
    useUiStore.setState({ canvasLayout: undefined });
  });

  it('action_menu_has_ui_block_marker: the open object action menu carries data-ui-block="menu"', () => {
    const { container } = render(<ObjectOverlay />);
    act(() => {
      phaserToReact.emit('objectClick', { id: firstId, bounds: OBJECT_BOUNDS });
    });

    expect(container.querySelector('[data-ui-block="menu"]')).not.toBeNull();
  });

  it('header_has_ui_block_marker: the header root carries data-ui-block="header"', () => {
    useUiStore.setState(useUiStore.getInitialState(), true);
    useUiStore.setState({ roundLoading: false, round: roundFixture, roundError: undefined });
    const { container } = render(<HeaderOverlay />);

    expect(container.querySelector('[data-ui-block="header"]')).not.toBeNull();
  });

  it('story_panel_has_ui_block_marker: the story panel root carries data-ui-block="story"', () => {
    const { container } = render(<StoryPanel />);

    expect(container.querySelector('[data-ui-block="story"]')).not.toBeNull();
  });

  it('tabs_have_ui_block_marker: the game tabs roots carry data-ui-block="tabs"', () => {
    const { container } = render(<GameTabs tabs={['story', 'log', 'inventory']} active="story" onChange={() => {}} />);

    expect(container.querySelector('[data-ui-block="tabs"]')).not.toBeNull();
  });
});

describe('focused object opens the action menu', () => {
  beforeEach(() => {
    useGameStore.getState().hydrate();
    useGameStore.getState().setFocusedObject(null);
    useUiStore.setState({ canvasLayout: START_LAYOUT });
    vi.mocked(performObjectAction).mockClear();
  });

  // Vitest runs without globals, so RTL does not clean up on its own; unmount between tests so queries see one overlay.
  afterEach(() => {
    cleanup();
    useGameStore.getState().setFocusedObject(null);
    useUiStore.setState({ canvasLayout: undefined });
  });

  it('focused object renders the action menu and a pick runs the action once', async () => {
    // Given the bookshelf (it offers Inspect in the bundled scene) is set as the focused object
    const user = userEvent.setup();
    render(<ObjectOverlay />);
    act(() => {
      useGameStore.getState().setFocusedObject(BOOKSHELF_ID);
    });

    // Then the action menu is rendered
    expect(screen.getByRole('menu')).toBeTruthy();

    // When Inspect is picked from the menu
    const inspect = bookshelfSpec.actions.find((a) => a.id === 'inspect')!;
    await user.click(screen.getByRole('button', { name: `${inspect.label} ${bookshelfSpec.name}` }));

    // Then performObjectAction runs exactly once with the bookshelf and inspect
    expect(performObjectAction).toHaveBeenCalledTimes(1);
    expect(performObjectAction).toHaveBeenCalledWith(BOOKSHELF_ID, 'inspect');
  });
});

describe('ObjectOverlay wrapper clamp', () => {
  const REDO_LAYOUT: CanvasLayout = { left: 40, top: 60, zoom: 2, dpr: 1 };

  beforeEach(() => {
    useGameStore.getState().hydrate();
    useGameStore.getState().setFocusedObject(null);
    useUiStore.setState({ canvasLayout: REDO_LAYOUT });
  });

  afterEach(() => {
    cleanup();
    vi.mocked(labelAnchorModule.labelAnchor).mockReset();
    useGameStore.getState().setFocusedObject(null);
    useUiStore.setState({ canvasLayout: undefined });
  });

  it('clamps the overlay wrapper to the room rect for an anchor outside the room', () => {
    const ACTION_GROUP_W = 200;
    const ACTION_GROUP_H = 40;
    vi.mocked(labelAnchorModule.labelAnchor).mockReturnValue({ x: 100000, y: 100000 });
    render(<ObjectOverlay />);
    act(() => {
      phaserToReact.emit('objectClick', { id: 'bookshelf', bounds: OBJECT_BOUNDS });
    });
    const wrapper = screen.getByTestId('object-actions') as HTMLElement;
    expect(wrapper.style.left).toBe(`${REDO_LAYOUT.left + ROOM_W * REDO_LAYOUT.zoom - ACTION_GROUP_W}px`);
    expect(wrapper.style.top).toBe(`${REDO_LAYOUT.top + ROOM_H * REDO_LAYOUT.zoom - ACTION_GROUP_H}px`);
  });
});

// New behaviour (REQ-027): overlay position derives from game.scale.displaySize and the canvas bounds.
describe('ObjectOverlay follows game.scale', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    useGameStore.getState().setFocusedObject(null);
    useUiStore.setState({ canvasLayout: undefined });
  });

  function fakeGame() {
    const canvas = document.createElement('canvas');
    canvas.getBoundingClientRect = () =>
      ({ left: 10, top: 20, right: 250, bottom: 155, width: 240, height: 135, x: 10, y: 20, toJSON() {} }) as DOMRect;
    return { canvas, scale: { displaySize: { width: 240, height: 135 }, gameSize: { width: 480, height: 270 } } };
  }

  it.each([[375, 812], [1440, 900]])('label for the object is placed from displaySize and canvas bounds at %i x %i', (w, h) => {
    // Given a game scaled to 240x135 whose canvas sits at left 10, top 20, when the object is focused,
    // then the anchor handed to labelAnchor is the object's room position scaled by 240/480 and offset by the canvas.
    window.innerWidth = w;
    window.innerHeight = h;
    useGameStore.getState().hydrate();
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(LABEL_SIZE.width);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(LABEL_SIZE.height);
    const game = fakeGame();
    const spy = vi.mocked(labelAnchorModule.labelAnchor);
    spy.mockClear();
    render(<ObjectOverlay game={game as never} />);
    act(() => {
      useGameStore.getState().setFocusedObject(firstId);
    });
    const [objectRect, canvasRect] = spy.mock.calls[spy.mock.calls.length - 1];
    const k = 240 / 480;
    expect(canvasRect).toEqual({ x: 10, y: 20, width: 240, height: 135 });
    const b = spriteBounds(firstSpec.position, { x: 0, y: 0 }, firstSpec.scale, ROOM_OBJECT_SIZES[firstSpec.asset]);
    expect(objectRect.x).toBeCloseTo(10 + b.x * k);
    expect(objectRect.y).toBeCloseTo(20 + b.y * (135 / 270));
    expect(objectRect.width).toBeCloseTo(b.width * k);
    // A room point at (240,135) maps to left 10+120 and top 20+67.5.
    expect(10 + 240 * k).toBe(130);
    expect(20 + 135 * (135 / 270)).toBe(87.5);
  });
});
