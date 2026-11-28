// @vitest-environment jsdom
import { createElement } from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState } from '@game/state/gameState';
import { useGameStore } from '../src/store/gameStore';
import { useUiStore } from '../src/store/uiStore';
import { chooseOption } from '../src/runtime/chooseOption';
import { performObjectAction } from '../src/runtime/objectActions';
import { notifySession, SAVE_DELAY_MS, type Autosaver } from '../src/runtime/sessionAutosave';
import { SESSION_KEY } from '../src/runtime/sessionSnapshot';
import { STORAGE_KEY, writeSaved } from '../src/runtime/storage';
import { scene, world } from '../src/runtime/content';
import { GameTabs } from '../src/components/GameTabs';
import { StoryPanel } from '../src/components/StoryPanel';
import { disposeTestAutosaver, registerTestAutosaver } from './helpers/testAutosaver';

// Wraps the real notifySession in a spy: callers still reach the real autosaver, and the
// tests can count how many times each trigger notified it.
vi.mock('../src/runtime/sessionAutosave', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/runtime/sessionAutosave')>();
  return { ...actual, notifySession: vi.fn(actual.notifySession) };
});

const notifySpy = vi.mocked(notifySession);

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

describe('gameStore persistence', () => {
  let fake: ReturnType<typeof createFakeLocalStorage>;
  let autosaver: Autosaver;

  beforeEach(() => {
    vi.useFakeTimers();
    fake = createFakeLocalStorage();
    vi.stubGlobal('localStorage', fake);
    localStorage.clear();
    useGameStore.setState({ state: null });
    autosaver = registerTestAutosaver();
  });

  afterEach(() => {
    cleanup();
    disposeTestAutosaver(autosaver);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('hydrate restores a valid save', () => {
    writeSaved({ ...createInitialState(world, scene), inventory: ['key'] });

    useGameStore.getState().hydrate();

    expect(useGameStore.getState().state?.inventory).toEqual(['key']);
  });

  it('hydrate starts fresh on missing or corrupt save', () => {
    const initial = createInitialState(world, scene);

    // Missing save: nothing in storage.
    useGameStore.getState().hydrate();
    expect(useGameStore.getState().state).toEqual(initial);

    // Corrupt save: unparseable payload under the storage key.
    useGameStore.setState({ state: null });
    localStorage.setItem(STORAGE_KEY, '{bad');
    useGameStore.getState().hydrate();
    expect(useGameStore.getState().state).toEqual(initial);
  });

  it('setState saves after the quiet period and survives a failing storage', () => {
    useGameStore.getState().hydrate();

    useGameStore.getState().setState((prev) => ({
      ...prev,
      inventory: [...prev.inventory, 'rope'],
    }));

    // Debounced: nothing is written before SAVE_DELAY_MS has passed.
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();

    vi.advanceTimersByTime(SAVE_DELAY_MS);

    const saved = JSON.parse(localStorage.getItem(SESSION_KEY) as string);
    expect(saved.state.inventory).toContain('rope');
    expect(saved.version).toBe(2);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();

    // Adapted from the step's Storage.prototype spy: localStorage is the Map-backed fake here,
    // so the failing write is injected on the fake's setItem.
    vi.spyOn(fake, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });

    expect(() => {
      useGameStore.getState().setState((prev) => ({
        ...prev,
        inventory: [...prev.inventory, 'lamp'],
      }));
      vi.advanceTimersByTime(SAVE_DELAY_MS);
    }).not.toThrow();
    expect(useGameStore.getState().state?.inventory).toEqual(['rope', 'lamp']);
  });

  it('writes once for a burst', () => {
    // Given a hydrated game and a storage write spy
    useGameStore.getState().hydrate();
    const setItem = vi.spyOn(fake, 'setItem');

    // When five changes land within 1000ms of each other
    for (let i = 0; i < 5; i++) {
      useGameStore.getState().setState((prev) => ({
        ...prev,
        inventory: [...prev.inventory, `item-${i}`],
      }));
      vi.advanceTimersByTime(200);
    }
    // Then nothing has been written yet
    expect(setItem).not.toHaveBeenCalled();

    // When the quiet period passes after the last change
    vi.advanceTimersByTime(5000);

    // Then exactly one write happens, carrying all five changes
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(setItem.mock.calls[0][0]).toBe(SESSION_KEY);
    const saved = JSON.parse(localStorage.getItem(SESSION_KEY) as string);
    expect(saved.state.inventory).toEqual(['item-0', 'item-1', 'item-2', 'item-3', 'item-4']);
  });

  it('triggers schedule autosave', () => {
    // Given a hydrated game, with the spy counting notifySession calls per trigger
    useGameStore.getState().hydrate();
    notifySpy.mockClear();
    const results: Array<[string, number]> = [];
    const measure = (name: string, trigger: () => void) => {
      const before = notifySpy.mock.calls.length;
      trigger();
      results.push([name, notifySpy.mock.calls.length - before]);
    };

    // When each UI trigger fires
    measure('chooseOption', () => chooseOption(0));
    measure('performObjectAction', () => performObjectAction('bookshelf', 'search'));

    const tabs = render(createElement(GameTabs));
    measure('tab change', () => fireEvent.click(tabs.getByRole('tab', { name: 'Log' })));
    tabs.unmount();

    const panel = render(createElement(StoryPanel));
    measure('collapse toggle', () => fireEvent.click(panel.getByRole('button', { expanded: true })));
    panel.unmount();

    measure('sound toggle', () => useUiStore.getState().toggleSound());

    // Then every trigger notified the autosaver at least once
    expect(results.filter(([, calls]) => calls === 0)).toEqual([]);
  });

  it('upgrades old save', () => {
    // Given an old worldseed:game-state:v1 envelope with one extra inventory item
    const initial = createInitialState(world, scene);
    const legacyState = { ...initial, inventory: ['key'] };
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, state: legacyState }));

    // When the game hydrates
    useGameStore.getState().hydrate();

    // Then the saved state is restored from the old envelope
    expect(useGameStore.getState().state).toEqual(legacyState);
  });
});
