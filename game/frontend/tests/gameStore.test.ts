import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState } from '@game/state/gameState';
import { useGameStore } from '../src/store/gameStore';
import { useSessionStore } from '../src/store/sessionStore';
import { SESSION_KEY } from '../src/runtime/sessionSnapshot';
import { scene, world } from '../src/runtime/content';

describe('gameStore', () => {
  beforeEach(() => {
    useGameStore.setState({ state: null });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('hydrate applies partial snapshot: started true, storyLog, openTab log, default core state', () => {
    // Given a stored session holding only started, one story log entry and openTab 'log'
    const stored = {
      started: true,
      storyLog: [{ speaker: 'Boy', text: 'hi' }],
      openTab: 'log',
    };
    const map = new Map<string, string>([[SESSION_KEY, JSON.stringify(stored)]]);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => (map.has(key) ? (map.get(key) as string) : null),
      setItem: (key: string, value: string) => {
        map.set(key, String(value));
      },
      removeItem: (key: string) => {
        map.delete(key);
      },
    });

    // When the game store hydrates from storage
    useGameStore.getState().hydrate();

    // Then started is true, the readable fields are applied and the core state is the initial state
    const { state } = useGameStore.getState();
    expect(useSessionStore.getState().started).toBe(true);
    expect(useGameStore.getState().state).toEqual(createInitialState(world, scene));
    expect(useSessionStore.getState().storyLog).toHaveLength(1);
    expect(useSessionStore.getState().openTab).toBe('log');
    expect(state).toEqual(createInitialState(world, scene));
  });

  it('init seeds the state on the first call', () => {
    const first = createInitialState(world, scene);

    useGameStore.getState().init(first);

    expect(useGameStore.getState().state).toBe(first);
  });

  it('a second init does not overwrite the state already set', () => {
    const first = createInitialState(world, scene);
    const second = createInitialState(world, scene);
    useGameStore.getState().init(first);

    useGameStore.getState().init(second);

    expect(useGameStore.getState().state).toBe(first);
  });

  it('setState applies the updater to the current state', () => {
    const initial = createInitialState(world, scene);
    useGameStore.getState().init(initial);

    useGameStore.getState().setState((prev) => ({
      ...prev,
      activeDialogue: 'changed',
    }));

    const updated = useGameStore.getState().state;
    expect(updated).not.toBe(initial);
    expect(updated?.activeDialogue).toBe('changed');
  });

  it('setState is a no-op before init', () => {
    useGameStore.getState().setState((prev) => ({ ...prev, activeDialogue: 'changed' }));

    expect(useGameStore.getState().state).toBeNull();
  });
});
