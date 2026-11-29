import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameLayout } from '../src/components/GameLayout';
import { GameTabs } from '../src/components/GameTabs';
import { HeaderOverlay } from '../src/components/HeaderOverlay';
import { ObjectOverlay } from '../src/components/ObjectOverlay';
import { StoryPanel } from '../src/components/StoryPanel';
import { phaserToReact } from '../src/phaser/events';
import { collectUiRects, isOverUi } from '../src/phaser/pointerGuard';
import { createInputLayer, type InputPlugin, type ScenePointer, type ScenePointerDown, type ScenePointerUp, type WalkDriver } from '../src/phaser/input';
import { sceneSpec } from '../src/runtime/content';
import { useGameStore } from '../src/store/gameStore';
import { useUiStore } from '../src/store/uiStore';
import { performObjectAction } from '../src/runtime/objectActions';

// The sound manager is a fake: the overlays and the story panel may call it, and no audio plays in jsdom.
vi.mock('../src/runtime/sfx', () => ({ play: vi.fn() }));

// Phaser is an external dependency: stubbed so importing the input layer does not load the real engine in jsdom.
vi.mock('phaser', () => ({ default: {} }));

// The action runner is an external dependency of the overlay: replaced by a fake so the test counts its calls only.
vi.mock('../src/runtime/objectActions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/runtime/objectActions')>();
  return { ...actual, performObjectAction: vi.fn() };
});

// A fake input plugin that records the pointerdown and pointerup handlers so the test can fire them.
function fakeInput() {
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
    press: (point: { x: number; y: number }) => {
      const pointer = {
        worldX: point.x,
        event: { clientX: point.x, clientY: point.y, target: document.body, pointerType: 'mouse' },
      } as ScenePointer;
      for (const fn of handlers.pointerdown) fn(pointer, []);
      for (const fn of handlers.pointerup) fn(pointer, []);
    },
  };
}

// A DOMRect-shaped object for stubbing getBoundingClientRect in jsdom.
function rectOf(left: number, top: number, width: number, height: number): DOMRect {
  return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) } as DOMRect;
}

// Stubs the client rect of a rendered element; fails loudly when the element is missing.
function stub(el: Element | null, rect: DOMRect): void {
  if (!el) throw new Error('expected element is not rendered');
  (el as HTMLElement).getBoundingClientRect = () => rect;
}

const CANVAS = { width: 1120, height: 630 };
const FULL = rectOf(0, 0, CANVAS.width, CANVAS.height);
const HEADER = rectOf(0, 0, 1120, 48);
const TABS = rectOf(0, 380, 1120, 32);
const STORY = rectOf(0, 412, 1120, 218);
const MENU = rectOf(700, 250, 200, 40);

const firstSpec = sceneSpec.objects[0];
const OBJECT_BOUNDS = { x: 90, y: 35, width: 64, height: 48 };
const START_LAYOUT = { left: 0, top: 0, zoom: 1, dpr: 1 };

beforeEach(() => {
  useGameStore.getState().hydrate();
  useGameStore.getState().setFocusedObject(null);
  useUiStore.setState({ canvasLayout: START_LAYOUT });
});

// Vitest runs without globals, so RTL does not clean up on its own; unmount between tests so queries see one layout.
afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  useGameStore.getState().setFocusedObject(null);
  useUiStore.setState({ canvasLayout: undefined });
});

describe('collectUiRects on rendered GameLayout', () => {
  it('collectUiRects on rendered GameLayout: returns only the header, story panel, tabs and action menu boxes', () => {
    // Given GameLayout rendered with the real header, tabs, story panel and an open object action menu,
    // plus a Phaser host (a canvas wrapper) and a full-screen overlay root, both marked data-ui-block
    const { container } = render(
      <GameLayout
        header={<HeaderOverlay />}
        scene={
          <>
            <div data-testid="phaser-host" data-ui-block="">
              <canvas />
            </div>
            <div data-testid="overlay-root" data-ui-block="" />
            <ObjectOverlay />
          </>
        }
        story={
          <>
            <GameTabs tabs={['story', 'log', 'inventory']} active="story" onChange={() => {}} />
            <StoryPanel />
          </>
        }
      />,
    );
    act(() => {
      phaserToReact.emit('objectClick', { id: firstSpec.id, bounds: OBJECT_BOUNDS });
    });

    // When the test stubs the client rects of the host, the overlay root, the canvas and the four UI elements
    stub(container.querySelector('[data-testid="phaser-host"]'), FULL);
    stub(container.querySelector('[data-testid="overlay-root"]'), FULL);
    stub(container.querySelector('canvas'), FULL);
    stub(container.querySelector('[data-testid="header-bar"]'), HEADER);
    stub(container.querySelector('[role="tablist"]'), TABS);
    stub(container.querySelector('[data-ui-block="story"]'), STORY);
    stub(container.querySelector('[data-testid="object-actions"]'), MENU);
    const rects = collectUiRects(document);

    // Then exactly four rects are collected, and the host and overlay root are not among them
    expect(rects).toHaveLength(4);
    expect(rects).toContainEqual(HEADER);
    expect(rects).toContainEqual(TABS);
    expect(rects).toContainEqual(STORY);
    expect(rects).toContainEqual(MENU);
    expect(rects).not.toContainEqual(FULL);
  });

  it('collectUiRects on rendered GameLayout: a floor point is in no rect, and a point in each UI element is in a rect', () => {
    // Given the same rendered GameLayout with its UI rects stubbed (see the test above)
    const { container } = render(
      <GameLayout
        header={<HeaderOverlay />}
        scene={
          <>
            <div data-testid="phaser-host" data-ui-block="">
              <canvas />
            </div>
            <div data-testid="overlay-root" data-ui-block="" />
            <ObjectOverlay />
          </>
        }
        story={
          <>
            <GameTabs tabs={['story', 'log', 'inventory']} active="story" onChange={() => {}} />
            <StoryPanel />
          </>
        }
      />,
    );
    act(() => {
      phaserToReact.emit('objectClick', { id: firstSpec.id, bounds: OBJECT_BOUNDS });
    });
    stub(container.querySelector('[data-testid="phaser-host"]'), FULL);
    stub(container.querySelector('[data-testid="overlay-root"]'), FULL);
    stub(container.querySelector('canvas'), FULL);
    stub(container.querySelector('[data-testid="header-bar"]'), HEADER);
    stub(container.querySelector('[role="tablist"]'), TABS);
    stub(container.querySelector('[data-ui-block="story"]'), STORY);
    stub(container.querySelector('[data-testid="object-actions"]'), MENU);
    const rects = collectUiRects(document);

    // When points are checked: a floor point on the canvas outside every UI box, and one point inside each UI element
    // Then the floor point is not over UI, and each UI point is over UI
    expect(isOverUi(500, 200, rects)).toBe(false);
    expect(isOverUi(100, 20, rects)).toBe(true);
    expect(isOverUi(500, 390, rects)).toBe(true);
    expect(isOverUi(500, 500, rects)).toBe(true);
    expect(isOverUi(800, 270, rects)).toBe(true);
  });
});

describe('UI press does not move the boy', () => {
  it('UI press does not move the boy: a press on the story panel and then on the action menu starts no walk and leaves boy.x unchanged', () => {
    // Given GameLayout rendered with the story panel, tabs and an open object action menu, in the mocked layout used above
    const { container } = render(
      <GameLayout
        header={<HeaderOverlay />}
        scene={
          <>
            <div data-testid="phaser-host" data-ui-block="">
              <canvas />
            </div>
            <div data-testid="overlay-root" data-ui-block="" />
            <ObjectOverlay />
          </>
        }
        story={
          <>
            <GameTabs tabs={['story', 'log', 'inventory']} active="story" onChange={() => {}} />
            <StoryPanel />
          </>
        }
      />,
    );
    act(() => {
      phaserToReact.emit('objectClick', { id: firstSpec.id, bounds: OBJECT_BOUNDS });
    });
    stub(container.querySelector('[data-testid="phaser-host"]'), FULL);
    stub(container.querySelector('[data-testid="overlay-root"]'), FULL);
    stub(container.querySelector('canvas'), FULL);
    stub(container.querySelector('[data-testid="header-bar"]'), HEADER);
    stub(container.querySelector('[role="tablist"]'), TABS);
    stub(container.querySelector('[data-ui-block="story"]'), STORY);
    stub(container.querySelector('[data-testid="object-actions"]'), MENU);

    // And a boy at x 100 and a floor input layer whose walk driver moves the boy to any x it is given
    const boy = { x: 100 };
    const walk: WalkDriver & { walkToX: ReturnType<typeof vi.fn> } = {
      setTarget: vi.fn(),
      start: vi.fn(),
      walkToX: vi.fn((x: number) => {
        boy.x = x;
      }),
    };
    const input = fakeInput();
    const layer = createInputLayer(input.plugin, [], undefined, walk, container.querySelector('canvas'));

    try {
      // When a tap is pressed and released on the story panel, then on the action menu
      input.press({ x: 500, y: 500 });
      input.press({ x: 800, y: 270 });

      // Then no walk starts and boy.x is unchanged
      expect(walk.walkToX).toHaveBeenCalledTimes(0);
      expect(boy.x).toBe(100);
    } finally {
      layer.destroy();
    }
  });
});

describe('data-ui-block elements cover only their own box', () => {
  it('HeaderOverlay: the only data-ui-block element is the header bar itself', () => {
    // Given HeaderOverlay rendered on its own
    const { container } = render(<HeaderOverlay />);

    // When the data-ui-block elements are listed
    const marked = container.querySelectorAll('[data-ui-block]');

    // Then exactly one element is marked, and it is the header bar sized to its visible box
    expect(marked).toHaveLength(1);
    expect(marked[0].tagName).toBe('HEADER');
    expect(marked[0].getAttribute('data-testid')).toBe('header-bar');
  });

  it('StoryPanel: the data-ui-block element is the panel only, not its positioning container', () => {
    // Given StoryPanel rendered on its own
    const { container } = render(<StoryPanel />);

    // When the data-ui-block elements are listed
    const marked = container.querySelectorAll('[data-ui-block]');

    // Then exactly one element is marked, it holds the panel header, and its parent is not marked
    expect(marked).toHaveLength(1);
    expect(marked[0].getAttribute('data-ui-block')).toBe('story');
    expect(marked[0].querySelector('[data-testid="story-panel-header"]')).not.toBeNull();
    expect(marked[0].parentElement?.hasAttribute('data-ui-block')).toBe(false);
  });

  it('GameTabs: only the tab bar carries data-ui-block, the tab panel does not', () => {
    // Given GameTabs rendered on its own
    const { container } = render(<GameTabs tabs={['story', 'log', 'inventory']} active="story" onChange={() => {}} />);

    // When the data-ui-block elements are listed
    const marked = container.querySelectorAll('[data-ui-block]');

    // Then exactly one element is marked, the tab bar, and the tab panel is not marked
    expect(marked).toHaveLength(1);
    expect(marked[0].getAttribute('role')).toBe('tablist');
    expect(container.querySelector('[role="tabpanel"]')).toBeNull();
    container.querySelectorAll('[role="tab"]').forEach((tab) => expect(tab.hasAttribute('data-ui-block')).toBe(false));
  });

  it('ObjectOverlay: only the open action menu carries data-ui-block, the name label does not', () => {
    // Given ObjectOverlay rendered with an object clicked
    const { container } = render(<ObjectOverlay />);
    act(() => {
      phaserToReact.emit('objectClick', { id: firstSpec.id, bounds: OBJECT_BOUNDS });
    });

    // When the data-ui-block elements are listed
    const marked = container.querySelectorAll('[data-ui-block]');

    // Then exactly one element is marked, the action menu, and the label container is not marked
    expect(marked).toHaveLength(1);
    expect(marked[0].getAttribute('data-testid')).toBe('object-actions');
    expect(container.querySelector('[data-testid="object-label"]')?.hasAttribute('data-ui-block')).toBe(false);
  });
});

describe('bottom sheet at 390x844', () => {
  it('collectUiRects includes the bottom-sheet story panel at 390x844: header, bottom sheet, tabs and action menu rects are collected, and a point on the sheet is over UI while open floor is not', () => {
    // Given GameLayout rendered at 390x844 with the real header, tabs, story panel (a bottom sheet) and an open object action menu
    const { container } = render(
      <GameLayout
        header={<HeaderOverlay />}
        scene={
          <>
            <div data-testid="phaser-host" data-ui-block="">
              <canvas />
            </div>
            <div data-testid="overlay-root" data-ui-block="" />
            <ObjectOverlay />
          </>
        }
        story={
          <>
            <GameTabs tabs={['story', 'log', 'inventory']} active="story" onChange={() => {}} />
            <StoryPanel />
          </>
        }
      />,
    );
    act(() => {
      phaserToReact.emit('objectClick', { id: firstSpec.id, bounds: OBJECT_BOUNDS });
    });

    // When the client rects are stubbed for a 390x844 viewport: the bottom sheet starts at y 500 and tabs sit just above it
    const PHONE_FULL = rectOf(0, 0, 390, 844);
    const PHONE_HEADER = rectOf(0, 0, 390, 48);
    const PHONE_TABS = rectOf(0, 468, 390, 32);
    const PHONE_SHEET = rectOf(0, 500, 390, 344);
    const PHONE_MENU = rectOf(150, 250, 200, 40);
    stub(container.querySelector('[data-testid="phaser-host"]'), PHONE_FULL);
    stub(container.querySelector('[data-testid="overlay-root"]'), PHONE_FULL);
    stub(container.querySelector('canvas'), PHONE_FULL);
    stub(container.querySelector('[data-testid="header-bar"]'), PHONE_HEADER);
    stub(container.querySelector('[role="tablist"]'), PHONE_TABS);
    stub(container.querySelector('[data-ui-block="story"]'), PHONE_SHEET);
    stub(container.querySelector('[data-testid="object-actions"]'), PHONE_MENU);
    const rects = collectUiRects(document);

    // Then the bottom-sheet story panel rect is among the collected rects, and the point (100,600) on the sheet is over UI
    expect(rects).toHaveLength(4);
    expect(rects).toContainEqual(PHONE_SHEET);
    expect(isOverUi(100, 600, rects)).toBe(true);
    // And the open floor point (100,300) is not over UI
    expect(isOverUi(100, 300, rects)).toBe(false);
  });
});

describe('overlay button tap', () => {
  it('overlay button tap runs action once without floor walk: tapping an action button calls performObjectAction once and starts no walk', () => {
    // Given ObjectOverlay rendered with an object clicked, its action menu stubbed as a UI rect,
    // and a boy with a floor input layer whose walk driver moves the boy
    const { container } = render(<ObjectOverlay />);
    act(() => {
      phaserToReact.emit('objectClick', { id: firstSpec.id, bounds: OBJECT_BOUNDS });
    });
    stub(container.querySelector('[data-testid="object-actions"]'), MENU);
    const button = container.querySelector<HTMLButtonElement>('[data-testid="object-actions"] button');
    if (!button) throw new Error('expected an action button to be rendered');
    vi.mocked(performObjectAction).mockClear();
    const boy = { x: 100 };
    const walk: WalkDriver & { walkToX: ReturnType<typeof vi.fn> } = {
      setTarget: vi.fn(),
      start: vi.fn(),
      walkToX: vi.fn((x: number) => {
        boy.x = x;
      }),
    };
    const input = fakeInput();
    const layer = createInputLayer(input.plugin, [], undefined, walk, { getBoundingClientRect: () => FULL });

    try {
      // When the player taps the button: the press lands on the action menu, then the click runs the action
      input.press({ x: 800, y: 270 });
      fireEvent.click(button);

      // Then the action runs once and no floor walk starts
      expect(vi.mocked(performObjectAction)).toHaveBeenCalledTimes(1);
      expect(walk.walkToX).toHaveBeenCalledTimes(0);
      expect(boy.x).toBe(100);
    } finally {
      layer.destroy();
    }
  });
});
