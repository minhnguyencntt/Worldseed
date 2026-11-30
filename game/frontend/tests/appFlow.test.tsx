// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { phaserToReact } from '../src/phaser/events';
import { useUiStore } from '../src/store/uiStore';

// In-memory stand-in for runtime/storage so the flow never touches localStorage.
let saved: unknown = null;
vi.mock('../src/runtime/storage', () => ({
  readSaved: () => saved,
  writeSaved: (state: unknown) => {
    saved = state;
    return true;
  },
}));

// The Phaser canvas host and the round API are replaced: the panel must render from real store state
// without a canvas or a network request. Only getCurrentRound is overridden; ApiError stays real.
// The real host publishes its canvas rect to the uiStore; ObjectOverlay renders nothing without it,
// so the stand-in publishes a fixed layout on mount, as the canvas would (see appObjectClick.test.tsx).
vi.mock('../src/components/PhaserHost', async () => {
  const { useEffect } = await import('react');
  const { useUiStore } = await import('../src/store/uiStore');
  return {
    PhaserHost: () => {
      useEffect(() => {
        useUiStore.getState().setCanvasLayout({ left: 0, top: 0, zoom: 1, dpr: 1 });
      }, []);
      return null;
    },
  };
});
vi.mock('../src/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/api/client')>();
  const round: import('../src/api/client').Round = {
    id: 'round-1',
    number: 1,
    status: 'open',
    starts_at: '2026-01-01T00:00:00Z',
    ends_at: '2026-01-02T00:00:00Z',
  };
  return { ...actual, getCurrentRound: vi.fn(() => Promise.resolve(round)) };
});

// Phaser is replaced at every seam: the game factory, the scene class, and the
// 'phaser' module itself (config.ts loads it at import time, which crashes in jsdom).
const { createGameMock } = vi.hoisted(() => ({
  createGameMock: vi.fn(() => ({ destroy: vi.fn(), scale: { setZoom: vi.fn(), refresh: vi.fn() } })),
}));
vi.mock('../src/phaser/createGame', () => ({ createGame: createGameMock }));
vi.mock('../src/phaser/BootScene', () => ({ BootScene: class BootScene {} }));
vi.mock('phaser', () => ({
  default: { AUTO: 0, Scale: { FIT: 3, CENTER_BOTH: 1 }, Game: class {}, Scene: class {} },
}));
// jsdom has no ResizeObserver; PhaserHost observes its container with one.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

// Story history is shown in the Journey log tab; the mobile layout opens on the Story tab by default.
function openLogTab() {
  fireEvent.click(screen.getByRole('tab', { name: 'Journey log' }));
  return within(screen.getByTestId('journal-pane'));
}

describe('App flow: action menu', () => {
  beforeEach(() => {
    saved = null;
    // Keep the canvas layout from leaking between tests; the PhaserHost stand-in sets it again on mount.
    useUiStore.setState(useUiStore.getInitialState(), true);
  });

  afterEach(cleanup);

  function begin() {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'BEGIN' }));
  }

  it('Given the playing view, when the Bookshelf hotspot is clicked, then the Bookshelf action menu opens with Inspect, Push, Search and Leave', () => {
    begin();

    expect(screen.queryByRole('button', { name: 'Search Bookshelf' })).toBeNull();

    act(() => phaserToReact.emit('objectClick', { id: 'bookshelf', bounds: { x: 90, y: 35, width: 64, height: 48 } }));

    // ObjectOverlay names each action button "<Action> <Object>" and announces the object's
    // actions through its polite status region (see objectOverlayA11y.test.tsx).
    expect(screen.getByRole('button', { name: 'Inspect Bookshelf' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Push Bookshelf' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Search Bookshelf' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Leave Bookshelf' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Bookshelf. Actions: Inspect, Push, Search, Leave',
    );
  });

  it('Given the playing view, then the App-fed story panel shows the Journey log tab, six Inventory slots and the Dialogue region', () => {
    begin();

    // The default (story) tab holds the Dialogue region, so it is read before any tab is clicked.
    expect(screen.getByRole('region', { name: 'Dialogue' })).toBeInTheDocument();

    expect(screen.getByRole('tab', { name: 'Journey log' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Journey log' }));
    expect(screen.getByTestId('journal-pane')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Inventory' }));
    const inventory = screen.getByRole('list', { name: 'Inventory' });
    expect(within(inventory).getAllByRole('listitem')).toHaveLength(6);
  });
});

// The describe title carries "story" so the `-t 'story'` filter selects every test here.
describe('App flow: story actions and choices', () => {
  beforeEach(() => {
    saved = null;
    useUiStore.setState(useUiStore.getInitialState(), true);
  });

  afterEach(cleanup);

  function begin() {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'BEGIN' }));
  }

  it('Search adds the hidden door text to the story history', () => {
    begin();

    act(() => phaserToReact.emit('objectClick', { id: 'bookshelf', bounds: { x: 90, y: 35, width: 64, height: 48 } }));
    fireEvent.click(screen.getByRole('button', { name: 'Search Bookshelf' }));

    expect(openLogTab().getByRole('list')).toHaveTextContent(
      'A hidden door swings open behind the books.',
    );
  });

  it('choosing a dialogue option advances to the next dialogue node and records it', () => {
    begin();

    expect(screen.getByRole('region', { name: 'Dialogue' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Look around the room' }));

    // bedroom.yaml: 'look-around' is a follow-up node with a single 'Okay' choice, so the dialogue stays open.
    const dialogue = screen.getByRole('region', { name: 'Dialogue' });
    expect(within(dialogue).getByText('There is a bookshelf, a computer, a bed, a nightstand, a wardrobe, a toy chest, a backpack, a window and a door.')).toBeInTheDocument();
    expect(within(dialogue).getByRole('button', { name: 'Okay' })).toBeInTheDocument();
    expect(openLogTab().getByRole('list')).toHaveTextContent('Look around the room');
  });
});

describe('App flow: log pane', () => {
  beforeEach(() => {
    saved = null;
    useUiStore.setState(useUiStore.getInitialState(), true);
  });

  afterEach(cleanup);

  it.each([[375, 812], [1440, 900]])('log pane shows JournalPane after an action at %i x %i', (w, h) => {
    // Given the playing view at w x h, when Search Bookshelf is performed,
    // then the first JournalPane entry is the new event
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: h });
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'BEGIN' }));
    act(() => phaserToReact.emit('objectClick', { id: 'bookshelf', bounds: { x: 90, y: 35, width: 64, height: 48 } }));
    fireEvent.click(screen.getByRole('button', { name: 'Search Bookshelf' }));
    const pane = openLogTab();
    const rows = pane.getAllByTestId('event-row');
    expect(rows[0]).toHaveTextContent('A hidden door swings open behind the books.');
    expect(screen.queryByTestId('event-log')).toBeNull();
  });
});
