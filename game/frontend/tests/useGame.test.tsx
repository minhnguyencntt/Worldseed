// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGame } from '../src/runtime/useGame';
import { performObjectAction } from '../src/runtime/objectActions';
import { SAVE_DELAY_MS, type Autosaver } from '../src/runtime/sessionAutosave';
import { disposeTestAutosaver, registerTestAutosaver } from './helpers/testAutosaver';

// Storage is faked by jsdom's localStorage; tests/setup.ts clears it and restores spies after each test.
// Writes go through the real autosaver, so each test advances the fake clock past SAVE_DELAY_MS.
describe('useGame persistence', () => {
  let autosaver: Autosaver;

  beforeEach(() => {
    vi.useFakeTimers();
    autosaver = registerTestAutosaver();
  });

  afterEach(() => {
    disposeTestAutosaver(autosaver);
    vi.useRealTimers();
  });

  it('persists state across remount', () => {
    const first = renderHook(() => useGame());
    act(() => {
      performObjectAction('bookshelf', 'search');
    });
    expect(first.result.current.state.flags.secret_door_open).toBe(true);
    act(() => {
      vi.advanceTimersByTime(SAVE_DELAY_MS);
    });
    first.unmount();

    const second = renderHook(() => useGame());

    expect(second.result.current.state.flags.secret_door_open).toBe(true);
  });

  it('storage failure fallback: keeps playing when writes throw and starts fresh on corrupt saves', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockReturnValue('{bad');
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded');
    });

    const { result } = renderHook(() => useGame());

    expect(result.current.state.activeDialogue).toBe('intro');
    expect(() => {
      act(() => {
        performObjectAction('bookshelf', 'search');
      });
      act(() => {
        vi.advanceTimersByTime(SAVE_DELAY_MS);
      });
    }).not.toThrow();
    expect(setItem).toHaveBeenCalled();
    expect(result.current.state.flags.secret_door_open).toBe(true);
  });
});
