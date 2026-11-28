// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { createElement } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState } from '@game/state/gameState';
import { serializeState } from '@game/state/persistence';
import { useGameStore } from '../src/store/gameStore';
import { useSessionStore } from '../src/store/sessionStore';
import { useUiStore } from '../src/store/uiStore';
import { SESSION_KEY, buildSnapshot } from '../src/runtime/sessionSnapshot';
import { SAVE_DELAY_MS, type Autosaver } from '../src/runtime/sessionAutosave';
import { STORAGE_KEY } from '../src/runtime/storage';
import { scene, world } from '../src/runtime/content';
import { chooseOption } from '../src/runtime/chooseOption';
import { StoryPanel } from '../src/components/StoryPanel';
import { GameTabs } from '../src/components/GameTabs';
import { disposeTestAutosaver, registerTestAutosaver } from './helpers/testAutosaver';

// chooseOption touches the game runner; the restored UI only needs it as a click target, so it is a vi.fn.
vi.mock('../src/runtime/chooseOption', () => ({ chooseOption: vi.fn() }));

// The browser localStorage is the only external dependency: a Map-backed fake stands in for it.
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

function resetStores(): void {
  useGameStore.setState({ state: null, focusedObjectId: null });
  useSessionStore.getState().reset();
  useUiStore.setState({ soundEnabled: true });
}

describe('useGameStore hydrate restores the session snapshot', () => {
  let fake: ReturnType<typeof createFakeLocalStorage>;

  beforeEach(() => {
    fake = createFakeLocalStorage();
    vi.stubGlobal('localStorage', fake);
    resetStores();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('hydrate applies a valid v2 snapshot: core state from the snapshot, session fields and sound from their stores', () => {
    // Given a valid v2 snapshot with non-default values
    const core = { ...createInitialState(world, scene), inventory: ['key'] };
    const snapshot = buildSnapshot({
      started: true,
      boy: { x: 120, facing: 'left' },
      storyLog: [{ speaker: 'Mum', text: 'Dinner is ready.' }],
      story: { speaker: 'Mum', line: 'Dinner is ready.', choices: ['Coming'] },
      openTab: 'log',
      panelCollapsed: true,
      soundEnabled: false,
      state: core,
    });
    fake.setItem(SESSION_KEY, JSON.stringify(snapshot));

    // When the game store hydrates at boot
    useGameStore.getState().hydrate();

    // Then the core state and the session store match the snapshot
    expect(useGameStore.getState().state?.currentScene).toBe(snapshot.currentScene);
    expect(useGameStore.getState().state?.inventory).toEqual(['key']);
    expect(useSessionStore.getState().started).toBe(true);
    expect(useSessionStore.getState().openTab).toBe('log');
    expect(useSessionStore.getState().panelCollapsed).toBe(true);
    expect(useSessionStore.getState().boy).toEqual({ x: 120, facing: 'left' });
    expect(useSessionStore.getState().storyLog).toEqual([{ speaker: 'Mum', text: 'Dinner is ready.' }]);
    expect(useUiStore.getState().soundEnabled).toBe(false);
  });

  it('hydrate upgrades a v1-only save: started is true and the core state is restored', () => {
    // Given only the legacy v1 envelope is in storage
    const core = { ...createInitialState(world, scene), inventory: ['key'] };
    fake.setItem(STORAGE_KEY, serializeState(core));

    // When the game store hydrates
    useGameStore.getState().hydrate();

    // Then the upgraded session is started and the saved inventory is restored
    expect(useSessionStore.getState().started).toBe(true);
    expect(useGameStore.getState().state?.inventory).toEqual(['key']);
  });

  it('hydrate falls back to a fresh state and removes the key when the v2 value is corrupt', () => {
    // Given a corrupt string under the v2 session key
    fake.setItem(SESSION_KEY, '{bad');

    // When the game store hydrates
    useGameStore.getState().hydrate();

    // Then the state is the fresh initial state, the session is not started, and the corrupt key is gone
    expect(useGameStore.getState().state).toEqual(createInitialState(world, scene));
    expect(useSessionStore.getState().started).toBe(false);
    expect(fake.getItem(SESSION_KEY)).toBeNull();
  });
});

describe('useGameStore setState writes once after SAVE_DELAY_MS', () => {
  let fake: ReturnType<typeof createFakeLocalStorage>;
  let autosaver: Autosaver;

  beforeEach(() => {
    vi.useFakeTimers();
    fake = createFakeLocalStorage();
    vi.stubGlobal('localStorage', fake);
    resetStores();
    autosaver = registerTestAutosaver();
    useGameStore.getState().hydrate();
  });

  afterEach(() => {
    disposeTestAutosaver(autosaver);
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('Given three setState calls at t=0s, 2s and 4s, when t=8.999s, then no session write has happened yet', () => {
    const setItem = vi.spyOn(fake, 'setItem');

    useGameStore.getState().setState((prev) => ({ ...prev, inventory: [...prev.inventory, 'a'] }));
    vi.advanceTimersByTime(2000);
    useGameStore.getState().setState((prev) => ({ ...prev, inventory: [...prev.inventory, 'b'] }));
    vi.advanceTimersByTime(2000);
    useGameStore.getState().setState((prev) => ({ ...prev, inventory: [...prev.inventory, 'c'] }));

    vi.advanceTimersByTime(SAVE_DELAY_MS - 1);

    expect(setItem).not.toHaveBeenCalledWith(SESSION_KEY, expect.anything());
  });

  it('Given three setState calls at t=0s, 2s and 4s, when t=9s, then the session key is written exactly once with the latest state and the v1 key is never written', () => {
    const setItem = vi.spyOn(fake, 'setItem');

    useGameStore.getState().setState((prev) => ({ ...prev, inventory: [...prev.inventory, 'a'] }));
    vi.advanceTimersByTime(2000);
    useGameStore.getState().setState((prev) => ({ ...prev, inventory: [...prev.inventory, 'b'] }));
    vi.advanceTimersByTime(2000);
    useGameStore.getState().setState((prev) => ({ ...prev, inventory: [...prev.inventory, 'c'] }));

    vi.advanceTimersByTime(SAVE_DELAY_MS);

    const sessionWrites = setItem.mock.calls.filter(([key]) => key === SESSION_KEY);
    expect(sessionWrites).toHaveLength(1);
    expect(setItem).not.toHaveBeenCalledWith(STORAGE_KEY, expect.anything());
    const saved = JSON.parse(fake.getItem(SESSION_KEY) as string);
    expect(saved.version).toBe(2);
    expect(saved.state.inventory).toEqual(['a', 'b', 'c']);
  });
});
