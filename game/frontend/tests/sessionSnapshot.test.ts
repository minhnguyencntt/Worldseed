import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState } from '@game/state/gameState';
import { serializeState } from '@game/state/persistence';
import {
  SESSION_KEY,
  buildSnapshot,
  parseSnapshot,
  readSession,
  writeSession,
  type SessionSnapshot,
} from '../src/runtime/sessionSnapshot';
import { STORAGE_KEY } from '../src/runtime/storage';
import { scene, world } from '../src/runtime/content';

// Fake in-memory Storage: no real localStorage is touched.
type FakeStorage = Storage & {
  getItem: ReturnType<typeof vi.fn>;
  setItem: ReturnType<typeof vi.fn>;
  removeItem: ReturnType<typeof vi.fn>;
};

function makeFakeStorage(initial: Record<string, string> = {}): FakeStorage {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    clear: () => map.clear(),
    getItem: vi.fn((key: string) => (map.has(key) ? (map.get(key) as string) : null)),
    setItem: vi.fn((key: string, value: string) => {
      map.set(key, String(value));
    }),
    removeItem: vi.fn((key: string) => {
      map.delete(key);
    }),
  } as unknown as FakeStorage;
}

function makeThrowingStorage(): FakeStorage {
  const boom = () => {
    throw new Error('storage unavailable');
  };
  return {
    get length() {
      return 0;
    },
    key: boom,
    clear: boom,
    getItem: vi.fn(boom),
    setItem: vi.fn(boom),
    removeItem: vi.fn(boom),
  } as unknown as FakeStorage;
}

function buildFullSnapshot(): SessionSnapshot {
  const state = createInitialState(world, scene);
  return buildSnapshot({
    started: true,
    state,
    boy: { x: 120, facing: 'left' },
    storyLog: [
      { speaker: 'Boy', text: 'First line' },
      { speaker: 'Mom', text: 'Second line' },
    ],
    story: { speaker: 'Boy', line: 'Hi', choices: ['a', 'b'] },
    openTab: 'log',
    panelCollapsed: true,
    soundEnabled: false,
  });
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe('sessionSnapshot', () => {
  describe('round-trips every field', () => {
    it('round-trips every field of a v2 snapshot through JSON with the log order preserved', () => {
      // Given a full snapshot built from the real bundled world and scene
      const snap = buildFullSnapshot();

      // When it is serialized to JSON and parsed back
      const parsed = parseSnapshot(JSON.parse(JSON.stringify(snap)));

      // Then every field equals the original, including the storyLog order
      expect(parsed).toEqual(snap);
      expect(parsed?.storyLog.map((e) => e.text)).toEqual(['First line', 'Second line']);
    });

    it('takes currentScene from the core state', () => {
      const snap = buildFullSnapshot();

      expect(snap.currentScene).toBe(snap.state.currentScene);
    });

    it('round-trips a snapshot through writeSession and readSession on fake storage', () => {
      const storage = makeFakeStorage();
      const snap = buildFullSnapshot();

      expect(writeSession(snap, storage)).toBe(true);
      expect(storage.setItem).toHaveBeenCalledWith(SESSION_KEY, expect.any(String));
      expect(readSession(storage)).toEqual(snap);
    });
  });

  describe('defaults and discard', () => {
    it('fills openTab, panelCollapsed, soundEnabled and boy with defaults when only version and state are present', () => {
      const state = createInitialState(world, scene);
      const parsed = parseSnapshot({ version: 2, state });

      expect(parsed).not.toBeNull();
      expect(parsed?.openTab).toBe('inventory');
      expect(parsed?.panelCollapsed).toBe(false);
      expect(parsed?.soundEnabled).toBe(true);
      expect(parsed?.boy).toBeNull();
    });

    it.each([
      ['not json', 'not json'],
      ['the number 42', '42'],
      ['an array', '[]'],
    ])('returns null from parseSnapshot for %s', (_label, raw) => {
      expect(parseSnapshot(raw)).toBeNull();
    });

    it.each([
      ['not json', 'not json'],
      ['the number 42', '42'],
      ['an array', '[]'],
    ])('readSession returns null and removes the v2 key for %s', (_label, raw) => {
      const storage = makeFakeStorage({ [SESSION_KEY]: raw });

      expect(readSession(storage)).toBeNull();
      expect(storage.removeItem).toHaveBeenCalledWith('worldseed:session:v2');
    });
  });

  describe('partial and versionless snapshots', () => {
    it('new: parseSnapshot keeps readable fields without state', () => {
      // Given a v2 snapshot with no state key, but readable started, storyLog and openTab fields
      const parsed = parseSnapshot({
        version: 2,
        started: true,
        storyLog: [{ speaker: 'Boy', text: 'hi' }],
        openTab: 'log',
      });

      // Then the readable fields are kept and the core state is the initial state
      expect(parsed).not.toBeNull();
      expect(parsed?.started).toBe(true);
      expect(parsed?.storyLog).toEqual([{ speaker: 'Boy', text: 'hi' }]);
      expect(parsed?.openTab).toBe('log');
      expect(parsed?.state).toEqual(createInitialState(world, scene));
    });

    it('new: parseSnapshot accepts missing or older version', () => {
      // Given a snapshot with no version key
      const noVersion = parseSnapshot({ started: true, soundEnabled: false });
      // And a snapshot with the older version 1
      const versionOne = parseSnapshot({ version: 1, started: true, soundEnabled: false });

      // Then both are accepted and keep their readable fields
      expect(noVersion).not.toBeNull();
      expect(noVersion?.started).toBe(true);
      expect(noVersion?.soundEnabled).toBe(false);
      expect(versionOne).not.toBeNull();
      expect(versionOne?.started).toBe(true);
      expect(versionOne?.soundEnabled).toBe(false);
    });

    it('new: parseSnapshot returns null for non-object input (a string and null)', () => {
      // Given a plain non-JSON string and a null value
      // Then parseSnapshot returns null for both
      expect(parseSnapshot('x')).toBeNull();
      expect(parseSnapshot(null)).toBeNull();
    });
  });

  describe('legacy v1 upgrade and throwing storage', () => {
    it('upgrades a lone v1 save to a snapshot with started true and empty story, and keeps the v1 key', () => {
      const state = createInitialState(world, scene);
      const storage = makeFakeStorage({ [STORAGE_KEY]: JSON.stringify({ version: 1, state }) });

      const snap = readSession(storage);

      expect(snap).not.toBeNull();
      expect(snap?.started).toBe(true);
      expect(snap?.boy).toBeNull();
      expect(snap?.story).toEqual({ speaker: '', line: '', choices: [] });
      expect(snap?.openTab).toBe('inventory');
      expect(snap?.state).toEqual(state);
      expect(storage.getItem(STORAGE_KEY)).not.toBeNull();
      expect(storage.removeItem).not.toHaveBeenCalledWith(STORAGE_KEY);
    });

    it('upgrades a v1 save written by serializeState', () => {
      const state = createInitialState(world, scene);
      const storage = makeFakeStorage({ [STORAGE_KEY]: serializeState(state) });

      expect(readSession(storage)?.state).toEqual(state);
    });

    it('readSession returns null without throwing when getItem, setItem and removeItem all throw', () => {
      const storage = makeThrowingStorage();

      expect(() => readSession(storage)).not.toThrow();
      expect(readSession(storage)).toBeNull();
    });

    it('writeSession returns false without throwing when storage throws', () => {
      const storage = makeThrowingStorage();
      const snap = buildFullSnapshot();

      expect(() => writeSession(snap, storage)).not.toThrow();
      expect(writeSession(snap, storage)).toBe(false);
    });
  });

  describe('readSession partial and corrupt', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('readSession returns the partial result for a stored partial snapshot (started true, openTab log)', () => {
      // Given a stored session holding only started and openTab, read through the browser localStorage
      vi.stubGlobal('localStorage', makeFakeStorage({ [SESSION_KEY]: JSON.stringify({ started: true, openTab: 'log' }) }));

      // When the session is read with the default storage
      const session = readSession();

      // Then the partial result is returned with started true and openTab 'log'
      expect(session).not.toBeNull();
      expect(session?.started).toBe(true);
      expect(session?.openTab).toBe('log');
    });

    it('readSession returns null for corrupt stored JSON ("{not json")', () => {
      // Given a stored session value that is not valid JSON
      vi.stubGlobal('localStorage', makeFakeStorage({ [SESSION_KEY]: '{not json' }));

      // When the session is read with the default storage
      // Then the result is null
      expect(readSession()).toBeNull();
    });
  });
});
