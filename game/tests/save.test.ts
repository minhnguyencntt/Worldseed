import { describe, it, expect } from 'vitest';
import { resolve } from 'node:path';
import { loadWorld } from '../src/content/loader';
import { createInitialState } from '../src/state/gameState';
import * as runState from '../src/state/runState';
import * as save from '../src/state/save';

const WORLD_DIR = resolve(__dirname, '../src/content/worlds/the-boys-room');

function freshRun(): any {
  const world = loadWorld(WORLD_DIR);
  const scene = world.scenes.find((s) => s.id === world.startScene)!;
  return { ...createInitialState(world as any, scene), takenItems: [], openedContainers: [] };
}

describe('run save with containers', () => {
  it('takeItem survives save reload', () => {
    // Given an item taken from the bookshelf on a fresh run
    const taken = (runState as any).takeItem(freshRun(), 'bookshelf', 'dragons-book');
    expect(taken.takenItems).toContain('dragons-book');
    expect(taken.inventory).toContain('dragons-book');
    // When saved and loaded
    const loaded = (save as any).loadRun((save as any).serializeRun(taken));
    // Then takenItems still holds it
    expect(loaded.takenItems).toContain('dragons-book');
    expect(loaded.inventory).toContain('dragons-book');
  });

  it('openContainer survives save reload once', () => {
    let s = (runState as any).openContainer(freshRun(), 'bookshelf');
    s = (runState as any).openContainer(s, 'bookshelf');
    expect(s.openedContainers).toEqual(['bookshelf']);
    const loaded = (save as any).loadRun((save as any).serializeRun(s));
    expect(loaded.openedContainers).toEqual(['bookshelf']);
  });

  it('old save loads', () => {
    // Given a save without takenItems and openedContainers
    const { takenItems: _t, openedContainers: _o, ...old } = freshRun();
    const loaded = (save as any).loadRun((save as any).serializeRun(old));
    expect(loaded.takenItems).toEqual([]);
    expect(loaded.openedContainers).toEqual([]);
  });
});
