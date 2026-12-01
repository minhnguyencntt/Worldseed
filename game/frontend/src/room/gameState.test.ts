import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEY, createDefaultState, loadState, saveState, type GameState } from './gameState';

function makeStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
  };
}

const sampleState = (): GameState => ({
  position: { x: 120, y: 85 },
  looted: new Set(['chest:key']),
  inventory: [{ id: 'key', name: 'Brass key', description: 'Opens something.', icon: 'key' }],
  journal: ['Woke up in my room.', 'Found a brass key in the chest.'],
});

describe('gameState persistence', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', makeStorage());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('save then load gives an equal state', () => {
    const state = sampleState();
    saveState(state);
    const loaded = loadState();
    expect(loaded.position).toEqual(state.position);
    expect(loaded.looted).toBeInstanceOf(Set);
    expect([...loaded.looted]).toEqual(['chest:key']);
    expect(loaded.inventory).toEqual(state.inventory);
    expect(loaded.journal).toEqual(state.journal);
    expect(loaded).toEqual(state);
  });

  it('pins the default spawn at (160,130)', () => {
    expect(createDefaultState().position).toEqual({ x: 160, y: 130 });
    expect(loadState().position).toEqual({ x: 160, y: 130 });
  });

  it('gives the default state when nothing is saved', () => {
    expect(loadState()).toEqual(createDefaultState());
  });

  it('falls back to the default state on corrupt JSON', () => {
    localStorage.setItem(STORAGE_KEY, '{not json');
    expect(loadState()).toEqual(createDefaultState());
  });

  it('falls back to the default state on valid JSON with the wrong shape', () => {
    for (const bad of [
      '42',
      'null',
      '[]',
      '{}',
      JSON.stringify({ position: 'here', looted: [], inventory: [], journal: [] }),
      JSON.stringify({ position: { x: 1, y: 2 }, looted: 'nope', inventory: [], journal: [] }),
      JSON.stringify({ position: { x: 1, y: 2 }, looted: [], inventory: {}, journal: [] }),
      JSON.stringify({ position: { x: 1, y: 2 }, looted: [], inventory: [], journal: [1, 2] }),
    ]) {
      localStorage.setItem(STORAGE_KEY, bad);
      expect(loadState(), bad).toEqual(createDefaultState());
    }
  });

  it('does not throw when localStorage is unavailable', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    });
    expect(() => saveState(sampleState())).not.toThrow();
    expect(loadState()).toEqual(createDefaultState());
  });
});
