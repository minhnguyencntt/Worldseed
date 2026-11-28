import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState } from '@game/state/gameState';
import { SESSION_KEY, buildSnapshot, type SessionSnapshot } from '../src/runtime/sessionSnapshot';
import { SAVE_DELAY_MS, createAutosaver, setActiveAutosaver } from '../src/runtime/sessionAutosave';
import { scene, world } from '../src/runtime/content';
import { useUiStore } from '../src/store/uiStore';

// The autosaver is driven entirely by an injected write mock, a fake event target and a
// fake document. No real localStorage, window or document is touched.

function buildFixtureSnapshot(): SessionSnapshot {
  return buildSnapshot({
    started: true,
    state: createInitialState(world, scene),
    boy: { x: 120, facing: 'right' },
    storyLog: [{ speaker: 'Boy', text: 'Hello' }],
    story: { speaker: 'Boy', line: 'Hi', choices: [] },
    openTab: 'inventory',
    panelCollapsed: false,
    soundEnabled: true,
  });
}

function makeFakeDoc(visibilityState: 'visible' | 'hidden' = 'visible') {
  const target = new EventTarget();
  return Object.assign(target, { visibilityState }) as unknown as EventTarget & {
    visibilityState: DocumentVisibilityState;
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('mute is saved at once', () => {
  function makeFakeStorage() {
    const items = new Map<string, string>();
    return {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => {
        items.set(key, value);
      },
      removeItem: (key: string) => {
        items.delete(key);
      },
    };
  }

  function readSaved(storage: ReturnType<typeof makeFakeStorage>): Record<string, unknown> {
    const raw = storage.getItem(SESSION_KEY);
    expect(raw).not.toBeNull();
    return JSON.parse(raw as string) as Record<string, unknown>;
  }

  it('saves soundEnabled false at once on mute and true on unmute, without advancing the clock', () => {
    // Given a fake localStorage, sound on, and the autosaver registered with the sound toggle
    const storage = makeFakeStorage();
    vi.stubGlobal('localStorage', storage);
    useUiStore.setState({ soundEnabled: true });
    const autosaver = createAutosaver({
      collect: () =>
        buildSnapshot({
          started: true,
          state: createInitialState(world, scene),
          boy: { x: 120, facing: 'right' },
          storyLog: [],
          story: { speaker: '', line: '', choices: [] },
          openTab: 'inventory',
          panelCollapsed: false,
          soundEnabled: useUiStore.getState().soundEnabled,
        }),
    });
    setActiveAutosaver(autosaver);

    try {
      // When the sound button mutes (no timers advanced)
      useUiStore.getState().toggleSound();

      // Then the saved v2 JSON reads soundEnabled false and version 2 with the same keys
      const muted = readSaved(storage);
      expect(muted.soundEnabled).toBe(false);
      expect(muted.version).toBe(2);
      expect(Object.keys(muted).sort()).toEqual(
        [
          'boy',
          'currentScene',
          'openTab',
          'panelCollapsed',
          'soundEnabled',
          'started',
          'state',
          'story',
          'storyLog',
          'version',
        ],
      );

      // When the sound button unmutes (still no timers advanced)
      useUiStore.getState().toggleSound();

      // Then the saved value reads soundEnabled true and version 2
      const unmuted = readSaved(storage);
      expect(unmuted.soundEnabled).toBe(true);
      expect(unmuted.version).toBe(2);
    } finally {
      setActiveAutosaver(null);
      autosaver.dispose();
      vi.unstubAllGlobals();
    }
  });
});

describe('sessionAutosave', () => {
  describe('debounce', () => {
    it('debounces to one write 5s after last change', () => {
      // Given an autosaver with an injected write mock and a snapshot fixture
      const snapshot = buildFixtureSnapshot();
      const collect = vi.fn(() => snapshot);
      const write = vi.fn();
      const doc = makeFakeDoc();
      const target = new EventTarget();
      const autosaver = createAutosaver({ collect, write, target, doc: doc as unknown as Document });

      expect(SAVE_DELAY_MS).toBe(5000);

      // When changes are notified at t=0s, t=2s and t=4s
      autosaver.notify(); // t=0
      vi.advanceTimersByTime(2000);
      autosaver.notify(); // t=2s
      vi.advanceTimersByTime(2000);
      autosaver.notify(); // t=4s

      // Then nothing is written until 5s after the last notify
      vi.advanceTimersByTime(4999); // t=8.999s
      expect(write).toHaveBeenCalledTimes(0);

      // And exactly one write happens at t=9s
      vi.advanceTimersByTime(1); // t=9s
      expect(write).toHaveBeenCalledTimes(1);
      expect(collect).toHaveBeenCalledTimes(1);
      expect(write).toHaveBeenCalledWith(snapshot);

      // And no further write follows
      vi.advanceTimersByTime(10000);
      expect(write).toHaveBeenCalledTimes(1);

      autosaver.dispose();
    });
  });

  describe('flushes on hide', () => {
    it('flushes once immediately on pagehide and writes nothing later', () => {
      // Given a pending change on a window-like target
      const snapshot = buildFixtureSnapshot();
      const write = vi.fn();
      const target = new EventTarget();
      const doc = makeFakeDoc();
      const autosaver = createAutosaver({
        collect: () => snapshot,
        write,
        target,
        doc: doc as unknown as Document,
      });
      autosaver.notify();

      // When the page fires pagehide
      target.dispatchEvent(new Event('pagehide'));

      // Then the pending change is written at once
      expect(write).toHaveBeenCalledTimes(1);

      // And the cancelled timer does not write a second time
      vi.advanceTimersByTime(10000);
      expect(write).toHaveBeenCalledTimes(1);

      autosaver.dispose();
    });

    it('flushes once immediately when the document becomes hidden', () => {
      // Given a pending change and a document that becomes hidden
      const snapshot = buildFixtureSnapshot();
      const write = vi.fn();
      const target = new EventTarget();
      const doc = makeFakeDoc('visible');
      const autosaver = createAutosaver({
        collect: () => snapshot,
        write,
        target,
        doc: doc as unknown as Document,
      });
      autosaver.notify();

      // When visibilityState changes to hidden and visibilitychange fires
      doc.visibilityState = 'hidden';
      doc.dispatchEvent(new Event('visibilitychange'));

      // Then the pending change is written at once, once only
      expect(write).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(10000);
      expect(write).toHaveBeenCalledTimes(1);

      autosaver.dispose();
    });

    it('flushes nothing when visibilitychange fires with the document visible', () => {
      // Given a pending change and a visible document
      const write = vi.fn();
      const target = new EventTarget();
      const doc = makeFakeDoc('visible');
      const autosaver = createAutosaver({
        collect: buildFixtureSnapshot,
        write,
        target,
        doc: doc as unknown as Document,
      });
      autosaver.notify();

      // When visibilitychange fires while the document is visible
      doc.dispatchEvent(new Event('visibilitychange'));

      // Then no write happens yet
      expect(write).toHaveBeenCalledTimes(0);

      // And the normal debounced write still occurs at 5s
      vi.advanceTimersByTime(SAVE_DELAY_MS);
      expect(write).toHaveBeenCalledTimes(1);

      autosaver.dispose();
    });

    it('flushes nothing on a hide event when no change is pending', () => {
      // Given an autosaver with nothing notified
      const write = vi.fn();
      const target = new EventTarget();
      const doc = makeFakeDoc('hidden');
      const autosaver = createAutosaver({
        collect: buildFixtureSnapshot,
        write,
        target,
        doc: doc as unknown as Document,
      });

      // When pagehide and visibilitychange (hidden) both fire
      target.dispatchEvent(new Event('pagehide'));
      doc.dispatchEvent(new Event('visibilitychange'));

      // Then nothing is written
      expect(write).toHaveBeenCalledTimes(0);

      autosaver.dispose();
    });
  });

  describe('throw safety', () => {
    it('does not throw out of notify, flush or the page event when storage throws', () => {
      // Given a write mock that always throws
      const write = vi.fn(() => {
        throw new Error('storage unavailable');
      });
      const target = new EventTarget();
      const doc = makeFakeDoc('visible');
      const autosaver = createAutosaver({
        collect: buildFixtureSnapshot,
        write,
        target,
        doc: doc as unknown as Document,
      });

      // When notify is called and flush is called directly
      expect(() => autosaver.notify()).not.toThrow();
      expect(() => autosaver.flush()).not.toThrow();
      expect(write).toHaveBeenCalledTimes(1);

      // And a pending change is flushed by pagehide and by a hidden visibilitychange
      autosaver.notify();
      expect(() => target.dispatchEvent(new Event('pagehide'))).not.toThrow();
      autosaver.notify();
      doc.visibilityState = 'hidden';
      expect(() => doc.dispatchEvent(new Event('visibilitychange'))).not.toThrow();
      expect(write).toHaveBeenCalledTimes(3);

      autosaver.dispose();
    });

    it('does not throw out of the debounced timer when storage throws', () => {
      // Given a write mock that throws, and a pending change
      const write = vi.fn(() => {
        throw new Error('quota exceeded');
      });
      const autosaver = createAutosaver({
        collect: buildFixtureSnapshot,
        write,
        target: new EventTarget(),
        doc: makeFakeDoc() as unknown as Document,
      });
      autosaver.notify();

      // When the debounce timer fires
      expect(() => vi.advanceTimersByTime(SAVE_DELAY_MS)).not.toThrow();
      expect(write).toHaveBeenCalledTimes(1);

      autosaver.dispose();
    });
  });
});
