import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectOverlay } from '../src/components/ObjectOverlay';
import { HeaderOverlay } from '../src/components/HeaderOverlay';
import { StoryPanel } from '../src/components/StoryPanel';
import { GameTabs } from '../src/components/GameTabs';
import { roundFixture } from './fixtures/api';
import { actionGroupRect, anchorFor, type CanvasLayout } from '../src/lib/anchor';
import { labelAnchor, type Rect } from '../src/ui-layout/labelAnchor';
import { phaserToReact } from '../src/phaser/events';
import { storyPanelPlacement } from '../src/layout/storyPanelPlacement';
import { storyPanelRect } from '../src/components/canvasRect';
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

function canvasRect(): Rect {
  return { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight };
}

// The object rectangle in viewport CSS pixels, derived from the anchorFor top-centre and bottom-centre points.
function objectRectFor(layout: CanvasLayout): Rect {
  const anchor = anchorFor({
    position: firstSpec.position,
    bounds: firstSpec.interactionBounds,
    scale: firstSpec.scale,
    zoom: layout.zoom,
    offset: { left: layout.left, top: layout.top },
    dpr: layout.dpr,
  });
  if (!anchor) throw new Error('first object has no interaction bounds');
  const width = firstSpec.interactionBounds!.width * firstSpec.scale * (layout.zoom / layout.dpr);
  return {
    x: anchor.top.x - width / 2,
    y: anchor.top.y,
    width,
    height: anchor.bottom.y - anchor.top.y,
  };
}

// The label position the overlay must place its plaque at, computed by calling labelAnchor on the same object rectangle.
// The story panel rectangle is the same one the overlay passes to labelAnchor, so the label is pushed off the panel the same way.
function expectedLabelPosition(layout: CanvasLayout) {
  const placement = storyPanelPlacement(window.innerWidth, window.innerHeight);
  const panel = storyPanelRect({
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    headerHeight: 0,
    placement: placement.kind,
    sheetHeight: placement.kind === 'bottom-sheet' ? placement.expandedHeight : 0,
  });
  return labelAnchor(objectRectFor(layout), canvasRect(), panel, LABEL_SIZE);
}

function plaque(container: HTMLElement) {
  return container.querySelector<HTMLElement>('[data-frame="plaque"]');
}

function actionPanel(container: HTMLElement) {
  return container.querySelector<HTMLElement>('[data-testid="object-actions"]');
}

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

  it('places the label and action group at the labelAnchor result', () => {
    const { container } = render(<ObjectOverlay />);

    act(() => {
      phaserToReact.emit('objectHover', { id: firstId, bounds: OBJECT_BOUNDS });
    });

    const label = expectedLabelPosition(START_LAYOUT);
    const labelRect: Rect = { x: label.x, y: label.y, width: LABEL_SIZE.width, height: LABEL_SIZE.height };
    const groupRect = actionGroupRect(labelRect, ACTION_GROUP_SIZE, null, canvasRect());

    expect(plaque(container)!.style.left).toBe(`${label.x}px`);
    expect(plaque(container)!.style.top).toBe(`${label.y}px`);
    expect(actionPanel(container)!.style.left).toBe(`${groupRect.x}px`);
    expect(actionPanel(container)!.style.top).toBe(`${groupRect.y}px`);
    expect(rectsIntersect(labelRect, groupRect)).toBe(false);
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

  it('anchors the plaque to the labelAnchor position of the object bounds', () => {
    const { container } = render(<ObjectOverlay />);

    act(() => {
      phaserToReact.emit('objectHover', { id: firstId, bounds: OBJECT_BOUNDS });
    });

    const label = expectedLabelPosition(START_LAYOUT);
    expect(plaque(container)!.style.left).toBe(`${label.x}px`);
    expect(plaque(container)!.style.top).toBe(`${label.y}px`);
  });

  it('renders one upper-case button per action of the object, in order', () => {
    render(<ObjectOverlay />);

    act(() => {
      phaserToReact.emit('objectHover', { id: firstId, bounds: OBJECT_BOUNDS });
    });

    const labels = firstSpec.actions.map((a) => a.label.toUpperCase());
    expect(labels.length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(labels);
  });

  it('moves on layout change', () => {
    const { container } = render(<ObjectOverlay />);
    act(() => {
      phaserToReact.emit('objectHover', { id: firstId, bounds: OBJECT_BOUNDS });
    });
    const before = expectedLabelPosition(START_LAYOUT);

    act(() => {
      useUiStore.setState({ canvasLayout: MOVED_LAYOUT });
    });

    const after = expectedLabelPosition(MOVED_LAYOUT);
    expect(after).not.toEqual(before);
    expect(plaque(container)!.style.left).toBe(`${after.x}px`);
    expect(plaque(container)!.style.top).toBe(`${after.y}px`);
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
    expect(container).toBeEmptyDOMElement();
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

    expect(container).toBeEmptyDOMElement();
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
    const { container } = render(<GameTabs />);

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
