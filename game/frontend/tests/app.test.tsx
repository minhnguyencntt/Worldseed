// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { phaserToReact } from '../src/phaser/events';
import { useUiStore } from '../src/store/uiStore';
import { disposeTestAutosaver, registerTestAutosaver } from './helpers/testAutosaver';
import type { Autosaver } from '../src/runtime/sessionAutosave';

// The real App is rendered with its real components. localStorage is jsdom's
// and is cleared between tests by tests/setup.ts.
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

// Story history is shown in the Log tab of the story slot; the Inventory tab is the default.
function openLogTab() {
  fireEvent.click(screen.getByRole('tab', { name: 'Log' }));
  return within(screen.getByRole('tabpanel'));
}

describe('App intro gate', () => {
  afterEach(cleanup);

  it('Given a fresh render, then the STORYFORGE heading, the intro and the BEGIN button show and no hotspot exists', () => {
    render(<App />);

    expect(screen.getByRole('heading', { level: 1, name: 'STORYFORGE' })).toBeInTheDocument();
    expect(screen.getByText('What should I do?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'BEGIN' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Bed' })).toBeNull();
  });

  it('Given BEGIN is clicked, then the intro is removed', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: 'BEGIN' }));

    expect(screen.queryByText('What should I do?')).toBeNull();
  });
});

describe('App playing view', () => {
  beforeEach(() => {
    useUiStore.setState(useUiStore.getInitialState(), true);
    useUiStore.getState().setCanvasLayout({ left: 0, top: 0, zoom: 1, dpr: 1 });
  });
  afterEach(cleanup);

  function begin() {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'BEGIN' }));
  }

  it('Given Begin clicked, then the Phaser host and opening dialogue render', () => {
    begin();

    expect(screen.getByTestId('phaser-host')).toBeInTheDocument();
    expect(
      screen.getByText("I don't know what to do next. What should we do?"),
    ).toBeInTheDocument();
  });

  it('Given the game view, when Bookshelf is clicked, then Inspect, Push, Search and Leave buttons appear', () => {
    begin();

    act(() => phaserToReact.emit('objectClick', { id: 'bookshelf', bounds: { x: 90, y: 35, width: 64, height: 48 } }));

    expect(screen.getByRole('button', { name: 'Inspect Bookshelf' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Push Bookshelf' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Search Bookshelf' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Leave Bookshelf' })).toBeInTheDocument();
  });

  it('Given Bookshelf menu, when Search is clicked, then history shows the hidden door text', () => {
    begin();

    act(() => phaserToReact.emit('objectClick', { id: 'bookshelf', bounds: { x: 90, y: 35, width: 64, height: 48 } }));
    fireEvent.click(screen.getByRole('button', { name: 'Search Bookshelf' }));

    expect(openLogTab().getByText('A hidden door swings open behind the books.')).toBeInTheDocument();
  });

  it('Given the opening dialogue, when Look around the room is clicked, then dialogue closes and history keeps the choice', () => {
    begin();

    fireEvent.click(screen.getByRole('button', { name: 'Look around the room' }));

    expect(screen.queryByRole('button', { name: 'Look around the room' })).toBeNull();
    expect(openLogTab().getByRole('list')).toHaveTextContent('Look around the room');
  });
});

describe('App remount and saved state', () => {
  let autosaver: Autosaver | null = null;

  beforeEach(() => {
    useUiStore.setState(useUiStore.getInitialState(), true);
    useUiStore.getState().setCanvasLayout({ left: 0, top: 0, zoom: 1, dpr: 1 });
  });
  afterEach(() => {
    cleanup();
    if (autosaver) {
      disposeTestAutosaver(autosaver);
      autosaver = null;
    }
  });

  function begin() {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'BEGIN' }));
  }

  it('Given a played game is unmounted, when the App remounts and Begin is clicked, then history and the Inventory list are restored', () => {
    // The real autosaver is registered as main.tsx does; its 5 s debounce is flushed before unmount.
    autosaver = registerTestAutosaver();
    const first = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'BEGIN' }));
    act(() => phaserToReact.emit('objectClick', { id: 'bookshelf', bounds: { x: 90, y: 35, width: 64, height: 48 } }));
    fireEvent.click(screen.getByRole('button', { name: 'Search Bookshelf' }));

    autosaver.flush();
    first.unmount();
    begin();

    expect(screen.getByRole('list', { name: 'Inventory' })).toBeInTheDocument();
    expect(openLogTab().getByRole('list')).toHaveTextContent(
      'A hidden door swings open behind the books.',
    );
  });

  it('Given no saved state, when Begin is clicked, then the game starts fresh at the opening dialogue with no story history', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockReturnValue(null);

    begin();

    expect(screen.getByRole('region', { name: 'Dialogue' })).toHaveTextContent(
      "I don't know what to do next. What should we do?",
    );
  });
});
