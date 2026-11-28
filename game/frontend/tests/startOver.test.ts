import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState } from '@game/state/gameState';
import { useGameStore } from '../src/store/gameStore';
import { useSessionStore } from '../src/store/sessionStore';
import { useUiStore } from '../src/store/uiStore';
import { scene, world } from '../src/runtime/content';
import { SAVE_DELAY_MS, notifySession, type Autosaver } from '../src/runtime/sessionAutosave';
import { SESSION_KEY, buildSnapshot, readSession } from '../src/runtime/sessionSnapshot';
import { STORAGE_KEY } from '../src/runtime/storage';
import { startOver } from '../src/runtime/startOver';
import { disposeTestAutosaver, registerTestAutosaver } from './helpers/testAutosaver';

// localStorage is the only external dependency: an in-memory fake with spied methods.
// The real autosaver, the real stores and the real startOver run unmodified.
function createFakeLocalStorage() {
  const map = new Map<string, string>();
  return {
    getItem: vi.fn((key: string) => (map.has(key) ? (map.get(key) as string) : null)),
    setItem: vi.fn((key: string, value: string) => {
      map.set(key, String(value));
    }),
    removeItem: vi.fn((key: string) => {
      map.delete(key);
    }),
    clear: () => map.clear(),
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    get length() {
      return map.size;
    },
  };
}

function seedSavedSession(fake: ReturnType<typeof createFakeLocalStorage>): void {
  fake.setItem(
    SESSION_KEY,
    JSON.stringify(
      buildSnapshot({
        started: true,
        boy: { x: 120, facing: 'right' },
        storyLog: [{ speaker: 'Boy', text: 'Hello' }],
        story: { speaker: 'Boy', line: 'Hi', choices: ['Yes'] },
        openTab: 'log',
        panelCollapsed: true,
        soundEnabled: false,
        state: { ...createInitialState(world, scene), flags: { met_mum: true } },
      }),
    ),
  );
  fake.setItem(STORAGE_KEY, '{"version":1,"state":{}}');
}

/** Puts the stores into a played state, as if the boy had moved and the story had advanced. */
function playRun(): void {
  useGameStore.setState({
    state: { ...createInitialState(world, scene), inventory: ['key'], flags: { met_mum: true }, history: ['opened door'] },
    focusedObjectId: 'bed',
  });
  useSessionStore.setState({
    started: true,
    boy: { x: 300, facing: 'left' },
    storyLog: [{ speaker: 'Boy', text: 'Hello' }],
    story: { speaker: 'Boy', line: 'Hi', choices: ['Yes'] },
    openTab: 'log',
    panelCollapsed: true,
  });
  useUiStore.setState({ soundEnabled: false });
}

let fake: ReturnType<typeof createFakeLocalStorage>;
let autosaver: Autosaver;

beforeEach(() => {
  vi.useFakeTimers();
  fake = createFakeLocalStorage();
  vi.stubGlobal('localStorage', fake);
  autosaver = registerTestAutosaver();
});

afterEach(() => {
  disposeTestAutosaver(autosaver);
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('startOver', () => {
  describe('clears storage and cancels autosave', () => {
    it('clears keys: Given saved keys and a pending autosave, when startOver runs, then both keys are removed and no write follows SAVE_DELAY_MS', () => {
      // Given a saved session under both keys
      seedSavedSession(fake);
      // And the stores are mutated so an autosave is pending
      playRun();
      notifySession();
      fake.setItem.mockClear();

      // When the player starts over
      startOver();

      // Then neither key is present
      expect(fake.getItem(SESSION_KEY)).toBeNull();
      expect(fake.getItem(STORAGE_KEY)).toBeNull();

      // And advancing past the save delay writes nothing
      vi.advanceTimersByTime(SAVE_DELAY_MS);
      expect(fake.setItem).not.toHaveBeenCalled();
      expect(fake.getItem(SESSION_KEY)).toBeNull();
    });
  });

  describe('resets state to defaults', () => {
    it('resets state to defaults: Given a played run, when startOver runs, then the game state equals createInitialState and the session and sound fields equal their defaults', () => {
      // Given a played run with non-default values in every store
      playRun();

      // When the player starts over
      startOver();

      // Then the game state equals the fresh initial state for the start scene
      expect(useGameStore.getState().state).toEqual(createInitialState(world, scene));
      expect(useGameStore.getState().focusedObjectId).toBeNull();

      // And the session fields equal the store defaults, with the not-begun flag set
      const initial = useSessionStore.getInitialState();
      const session = useSessionStore.getState();
      expect(session.started).toBe(false);
      expect(session.storyLog).toEqual([]);
      expect(session.boy).toEqual(initial.boy);
      expect(session.story).toEqual(initial.story);
      expect(session.openTab).toBe(initial.openTab);
      expect(session.panelCollapsed).toBe(initial.panelCollapsed);

      // And sound returns to its default
      expect(useUiStore.getState().soundEnabled).toBe(true);
    });
  });

  describe('fresh session after BEGIN', () => {
    it('fresh session after BEGIN persists: Given startOver ran, when BEGIN is pressed and the state changes, then the saved snapshot after SAVE_DELAY_MS restores through readSession', () => {
      // Given a played run that has been reset by startOver
      playRun();
      startOver();

      // When BEGIN sets the started flag the way App does, and the state changes
      useSessionStore.setState({ started: true });
      notifySession();
      useGameStore.getState().setState((prev) => ({ ...prev, flags: { ...prev.flags, met_mum: true } }));

      // And the quiet period passes
      vi.advanceTimersByTime(SAVE_DELAY_MS);

      // Then readSession restores a snapshot with started true and the new state
      const restored = readSession(fake);
      expect(restored).not.toBeNull();
      expect(restored?.started).toBe(true);
      expect(restored?.state.flags).toEqual({ met_mum: true });
      expect(restored?.state).toEqual(useGameStore.getState().state);
    });
  });
});
