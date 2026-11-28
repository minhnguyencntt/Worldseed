// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState } from '@game/state/gameState';
import { serializeState } from '@game/state/persistence';
import App from '../src/App';
import { useUiStore } from '../src/store/uiStore';
import { useSessionStore } from '../src/store/sessionStore';
import { SESSION_KEY, buildSnapshot, readSession } from '../src/runtime/sessionSnapshot';
import { STORAGE_KEY } from '../src/runtime/storage';
import { SAVE_DELAY_MS, type Autosaver } from '../src/runtime/sessionAutosave';
import { scene, world } from '../src/runtime/content';
import { disposeTestAutosaver, registerTestAutosaver } from './helpers/testAutosaver';

// External dependencies mocked: the Phaser runtime (game canvas), and the HTTP API client.
// Phaser is replaced at its seams: the host component, the boot scene and the 'phaser' module.
vi.mock('../src/components/PhaserHost', () => ({ PhaserHost: () => null }));
vi.mock('../src/phaser/BootScene', () => ({ BootScene: class BootScene {} }));
vi.mock('phaser', () => ({
  default: { AUTO: 0, Scale: { FIT: 3, CENTER_BOTH: 1 }, Game: class {}, Scene: class {} },
}));
vi.mock('../src/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/api/client')>();
  return {
    ...actual,
    getCurrentRound: vi.fn(async () => null),
    getWorld: vi.fn(async () => ({ id: 'the-boys-room', title: "The Boy's Room" })),
  };
});

// localStorage is the only other external dependency: a Map-backed fake stands in for it.
function createFakeLocalStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => (map.has(key) ? (map.get(key) as string) : null),
    setItem: (key: string, value: string) => {
      map.set(key, String(value));
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    clear: () => map.clear(),
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    get length() {
      return map.size;
    },
  };
}

function validSnapshotJson(started: boolean): string {
  return JSON.stringify(
    buildSnapshot({
      started,
      boy: null,
      storyLog: [],
      story: { speaker: '', line: '', choices: [] },
      openTab: 'inventory',
      panelCollapsed: false,
      soundEnabled: true,
      state: createInitialState(world, scene),
    }),
  );
}

describe('App restore', () => {
  let fake: ReturnType<typeof createFakeLocalStorage>;

  beforeEach(() => {
    vi.useFakeTimers();
    fake = createFakeLocalStorage();
    vi.stubGlobal('localStorage', fake);
    useUiStore.setState(useUiStore.getInitialState(), true);
    useSessionStore.getState().reset();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('Given a valid snapshot with started true, when App renders, then the room shows and the BEGIN intro is absent', () => {
    // Given a saved session that has already passed BEGIN
    fake.setItem(SESSION_KEY, validSnapshotJson(true));

    // When the app renders
    render(<App />);

    // Then the intro BEGIN button is not shown
    expect(screen.queryByRole('button', { name: /begin/i })).toBeNull();
  });

  it('Given no saved session, when App renders, then the BEGIN intro is shown', () => {
    // Given empty storage
    // When the app renders
    render(<App />);

    // Then the BEGIN button is shown
    expect(screen.getByRole('button', { name: /begin/i })).toBeInTheDocument();
  });

  it('Given a corrupt session value, when App renders, then the BEGIN intro is shown and nothing throws', () => {
    // Given an unreadable value under the session key
    fake.setItem(SESSION_KEY, '{not valid json');

    // When the app renders
    // Then rendering does not throw and the BEGIN button is shown
    expect(() => render(<App />)).not.toThrow();
    expect(screen.getByRole('button', { name: /begin/i })).toBeInTheDocument();
  });

  it('Given the BEGIN intro, when BEGIN is clicked and the save delay passes, then the saved session has started true', () => {
    // Given the real autosaver is registered and no session is saved
    const autosaver: Autosaver = registerTestAutosaver();
    try {
      render(<App />);

      // When BEGIN is clicked and the quiet period passes
      fireEvent.click(screen.getByRole('button', { name: /begin/i }));
      act(() => {
        vi.advanceTimersByTime(SAVE_DELAY_MS);
      });

      // Then the written session records started true
      expect(readSession()?.started).toBe(true);
    } finally {
      disposeTestAutosaver(autosaver);
    }
  });
});

describe('App Start over', () => {
  let fake: ReturnType<typeof createFakeLocalStorage>;

  beforeEach(() => {
    vi.useFakeTimers();
    fake = createFakeLocalStorage();
    vi.stubGlobal('localStorage', fake);
    useUiStore.setState(useUiStore.getInitialState(), true);
    useSessionStore.getState().reset();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('Start over: Given a saved run past BEGIN, when Cancel is clicked then the room stays with storage intact, and when Start over is confirmed then BEGIN shows and both keys are gone', () => {
    // Given a saved run under both storage keys, past BEGIN
    fake.setItem(SESSION_KEY, validSnapshotJson(true));
    fake.setItem(STORAGE_KEY, serializeState(createInitialState(world, scene)));
    render(<App />);
    expect(screen.queryByRole('button', { name: /begin/i })).toBeNull();

    // When the player opens the header Start over and clicks Cancel
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
    const cancelDialog = screen.getByRole('dialog');
    fireEvent.click(within(cancelDialog).getByRole('button', { name: 'Cancel' }));

    // Then the room stays, no BEGIN is shown, and both keys are still stored
    expect(screen.queryByRole('button', { name: /begin/i })).toBeNull();
    expect(screen.getByRole('button', { name: 'Start over' })).toBeInTheDocument();
    expect(fake.getItem(SESSION_KEY)).not.toBeNull();
    expect(fake.getItem(STORAGE_KEY)).not.toBeNull();

    // When the player opens Start over again and confirms it
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
    const confirmDialog = screen.getByRole('dialog');
    fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Start over' }));

    // Then the BEGIN button shows and both storage keys are gone
    expect(screen.getByRole('button', { name: /begin/i })).toBeInTheDocument();
    expect(fake.getItem(SESSION_KEY)).toBeNull();
    expect(fake.getItem(STORAGE_KEY)).toBeNull();
  });
});
