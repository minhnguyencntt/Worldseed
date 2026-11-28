// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState } from '@game/state/gameState';
import { useGame } from '../src/runtime/useGame';
import { performObjectAction } from '../src/runtime/objectActions';
import { STORAGE_KEY } from '../src/runtime/storage';
import { SESSION_KEY } from '../src/runtime/sessionSnapshot';
import { SAVE_DELAY_MS, type Autosaver } from '../src/runtime/sessionAutosave';
import { scene, world } from '../src/runtime/content';
import { disposeTestAutosaver, registerTestAutosaver } from './helpers/testAutosaver';

// jsdom's localStorage is the only external dependency; tests/setup.ts clears it after each test.
// Saves are debounced by the real autosaver, so each test advances the fake clock past SAVE_DELAY_MS.
function savedEnvelope(): { version: number; state: Record<string, unknown> } | null {
  const raw = localStorage.getItem(SESSION_KEY);
  return raw === null ? null : JSON.parse(raw);
}

function flushSave(): void {
  act(() => {
    vi.advanceTimersByTime(SAVE_DELAY_MS);
  });
}

describe('useGame save and reload', () => {
  let autosaver: Autosaver;

  beforeEach(() => {
    vi.useFakeTimers();
    autosaver = registerTestAutosaver();
  });

  afterEach(() => {
    disposeTestAutosaver(autosaver);
    vi.useRealTimers();
  });

  it('Given a played action, when the hook is saved, then the storage key holds a versioned envelope with the new state', () => {
    // Given a fresh game
    const { result } = renderHook(() => useGame());

    // When the player searches the bookshelf through useGame and the quiet period passes
    act(() => {
      performObjectAction('bookshelf', 'search');
    });
    flushSave();

    // Then the session autosave is written under the session key with version 2 and the updated flag
    const envelope = savedEnvelope();
    expect(envelope?.version).toBe(2);
    expect((envelope?.state.flags as Record<string, boolean>).secret_door_open).toBe(true);
  });

  it('Given a played action, when the game is reloaded, then useGame restores the same state it saved', () => {
    // Given a game where the bookshelf was searched and the page is then closed
    const first = renderHook(() => useGame());
    act(() => {
      performObjectAction('bookshelf', 'search');
    });
    flushSave();
    const savedState = first.result.current.state;
    first.unmount();

    // When a new mount reloads the game
    const reloaded = renderHook(() => useGame());

    // Then the restored state equals the state that was saved before reload
    expect(reloaded.result.current.state).toEqual(savedState);
    expect(reloaded.result.current.state.flags.secret_door_open).toBe(true);
  });

  it('Given a fresh game, when an action is applied, then after the quiet period the stored state matches memory', () => {
    // Given a fresh game with nothing saved yet
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
    const { result } = renderHook(() => useGame());

    // When an action is applied and the quiet period passes
    act(() => {
      performObjectAction('bookshelf', 'search');
    });
    flushSave();

    // Then the stored state matches the in-memory state
    expect(savedEnvelope()?.state).toEqual(JSON.parse(JSON.stringify(result.current.state)));
  });
});

describe('useGame corrupt save fallback', () => {
  let autosaver: Autosaver;

  beforeEach(() => {
    vi.useFakeTimers();
    autosaver = registerTestAutosaver();
  });

  afterEach(() => {
    disposeTestAutosaver(autosaver);
    vi.useRealTimers();
  });

  it('Given a corrupt save, when useGame mounts, then it starts a fresh game in the intro dialogue', () => {
    // Given the saved payload is not valid JSON
    localStorage.setItem(STORAGE_KEY, '{bad');

    // When useGame mounts
    const { result } = renderHook(() => useGame());

    // Then the fresh initial state is used
    expect(result.current.state.activeDialogue).toBe('intro');
    expect(result.current.state.flags.secret_door_open).toBeFalsy();
  });

  it('Given a save with an unsupported version, when useGame mounts, then it starts a fresh game', () => {
    // Given a save stamped with a version this build cannot read
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 99, state: { currentScene: 'bedroom' } }),
    );

    // When useGame mounts
    const { result } = renderHook(() => useGame());

    // Then the game starts fresh rather than loading the foreign state
    expect(result.current.state.currentScene).toBe(createInitialState(world, scene).currentScene);
    expect(result.current.state.activeDialogue).toBe('intro');
  });

  it('Given a corrupt save, when the player acts, then a valid session save is written under the session key', () => {
    // Given a corrupt save and a mounted game that started fresh
    localStorage.setItem(STORAGE_KEY, '{bad');
    const { result } = renderHook(() => useGame());

    // When the player searches the bookshelf and the quiet period passes
    act(() => {
      performObjectAction('bookshelf', 'search');
    });
    flushSave();

    // Then the session key holds a valid v2 save with the new flag
    const envelope = savedEnvelope();
    expect(envelope?.version).toBe(2);
    expect((envelope?.state.flags as Record<string, boolean>).secret_door_open).toBe(true);
  });
});
