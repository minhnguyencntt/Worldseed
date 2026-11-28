// @vitest-environment jsdom
import { StrictMode, createElement } from 'react';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGame } from '../src/runtime/useGame';
import { performObjectAction } from '../src/runtime/objectActions';
import { SAVE_DELAY_MS, type Autosaver } from '../src/runtime/sessionAutosave';
import { disposeTestAutosaver, registerTestAutosaver } from './helpers/testAutosaver';
import { useSessionStore } from '../src/store/sessionStore';
import { play } from '../src/runtime/sfx';
import { phaserToReact } from '../src/phaser/events';

// Sound is the external dependency; performObjectAction stays real but is wrapped so the test can count its calls.
vi.mock('../src/runtime/sfx', () => ({ play: vi.fn() }));
vi.mock('../src/runtime/objectActions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/runtime/objectActions')>();
  return { ...actual, performObjectAction: vi.fn(actual.performObjectAction) };
});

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

describe('useGame action runs once', () => {
  beforeEach(() => {
    vi.mocked(play).mockClear();
    vi.mocked(performObjectAction).mockClear();
  });

  it('act_calls_perform_once: one Inspect action calls performObjectAction once, plays sfx-inspect once and adds one story line', () => {
    const { result } = renderHook(() => useGame());
    expect(result.current.state).toBeDefined();
    const before = useSessionStore.getState().storyLog.length;

    act(() => {
      performObjectAction('bookshelf', 'inspect');
    });

    expect(performObjectAction).toHaveBeenCalledTimes(1);
    expect(performObjectAction).toHaveBeenCalledWith('bookshelf', 'inspect');
    expect(vi.mocked(play).mock.calls.filter(([sound]) => sound === 'inspect')).toHaveLength(1);
    expect(useSessionStore.getState().storyLog.length - before).toBe(1);
  });

  it('StrictMode mount keeps one bus handler', () => {
    renderHook(() => useGame(), {
      wrapper: ({ children }) => createElement(StrictMode, null, children),
    });
    const before = useSessionStore.getState().storyLog.length;

    act(() => {
      phaserToReact.emit('objectClick', { id: 'bookshelf', bounds: { x: 0, y: 0, width: 1, height: 1 } });
    });

    expect(performObjectAction).toHaveBeenCalledTimes(0);
    expect(useSessionStore.getState().storyLog.length).toBe(before);

    act(() => {
      performObjectAction('bookshelf', 'inspect');
    });

    expect(performObjectAction).toHaveBeenCalledTimes(1);
    expect(useSessionStore.getState().storyLog.length).toBe(before + 1);
  });
});
