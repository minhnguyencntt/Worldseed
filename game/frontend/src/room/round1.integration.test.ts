import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { boysRoom } from './rooms/boysRoom';
import { createDefaultState, loadState, saveState } from './gameState';
import { inspect, loot, search } from './interactions';
import { createGrid, findPath, isFree, type Cell } from './pathfinding';

function makeStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
  };
}

const CELL = 10;

function roomGrid() {
  const cols = boysRoom.width / CELL;
  const rows = boysRoom.height / CELL;
  const cells: Cell[] = [];
  for (const b of boysRoom.blocked) {
    for (let y = Math.floor(b.y / CELL); y < Math.ceil((b.y + b.height) / CELL); y++) {
      for (let x = Math.floor(b.x / CELL); x < Math.ceil((b.x + b.width) / CELL); x++) {
        cells.push({ x, y });
      }
    }
  }
  return createGrid(cols, rows, cells);
}

describe('round 1 room modules together', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', makeStorage());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('the default start position is walkable in the boy\'s room', () => {
    const grid = roomGrid();
    const state = createDefaultState();
    expect(isFree(grid, { x: Math.floor(state.position.x / CELL), y: Math.floor(state.position.y / CELL) })).toBe(true);
  });

  it('finds a path from the start position to the cell below every object', () => {
    const grid = roomGrid();
    const state = createDefaultState();
    const start = { x: Math.floor(state.position.x / CELL), y: Math.floor(state.position.y / CELL) };
    let checked = 0;
    for (const o of boysRoom.objects) {
      const target = { x: Math.floor(o.position.x / CELL), y: Math.floor(o.position.y / CELL) + 3 };
      if (!isFree(grid, target)) continue;
      checked++;
      const path = findPath(grid, start, target);
      expect(path, o.id).not.toBeNull();
      for (const c of path!) expect(isFree(grid, c)).toBe(true);
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('inspect, search and loot the bed, then persist and reload the state', () => {
    const state = createDefaultState();
    // The boy takes the seed from the Backpack first, as a new game does.
    search(boysRoom, state, 'backpack');
    const bed = boysRoom.objects.find((o) => o.id === 'bed')!;
    expect(inspect(boysRoom, state, 'bed').text).toBe(bed.inspect);
    expect(loot(boysRoom, state, 'bed').items).toEqual([]);
    search(boysRoom, state, 'bed');
    const result = loot(boysRoom, state, 'bed');
    expect(result.items.map((i) => i.id)).toEqual(['coins']);
    expect(loot(boysRoom, state, 'bed')).toEqual({ items: [], empty: true });
    // coins go into the purse as an amount, not into the backpack
    expect(state.purse).toBe(3);
    expect(state.inventory.map((i) => i.id)).toEqual(['seed']);

    saveState(state);
    const loaded = loadState();
    expect(loaded.position).toEqual(state.position);
    expect(loaded.looted.has('bed')).toBe(true);
    expect(loaded.inventory).toEqual(state.inventory);
    expect(loaded.inventory.map((i) => i.id)).toEqual(['seed']);
    expect(loaded.purse).toBe(3);
    expect(loaded.journal).toEqual(state.journal);
    expect(loaded).toEqual(state);
  });
});
