// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { createScreenManager, type ScreenHandle } from './ScreenManager';
import { createDefaultState, saveState, type GameState, type ScreenId, type StateStore } from '../room/gameState';

// Contract: 'forest' is a mounted screen. A save on the forest resumes on the forest, not the room, and
// going from the forest to the Home Garden destroys the forest screen first.

const storeOf = (state: GameState): StateStore => ({
  get state() {
    return state;
  },
  update(change) {
    change(state);
    saveState(state);
  },
  reset() {},
});

const SPAWNS = { room: { x: 40, y: 50 }, garden: { x: 165, y: 65 }, forest: { x: 160, y: 150 } };

function setup(state: GameState) {
  const host = document.createElement('div');
  document.body.replaceChildren(host);
  const destroyed: ScreenId[] = [];
  const mounted: ScreenId[] = [];
  const make = (id: ScreenId) => (): ScreenHandle => {
    mounted.push(id);
    const root = document.createElement('main');
    root.setAttribute('data-screen', id);
    return {
      root,
      destroy: () => {
        destroyed.push(id);
      },
    };
  };
  const manager = createScreenManager({
    host,
    store: storeOf(state),
    spawns: SPAWNS,
    screens: { room: make('room'), garden: make('garden'), forest: make('forest') },
  });
  return { host, state, manager, destroyed, mounted };
}

const screens = (host: HTMLElement) =>
  [...host.querySelectorAll('[data-screen]')].map((e) => e.getAttribute('data-screen'));

beforeEach(() => {
  localStorage.clear();
});

describe('forest screen routing', () => {
  it('a saved forest mounts the forest screen, not the room, and keeps the saved position', () => {
    const state = createDefaultState();
    state.started = true;
    state.screen = 'forest';
    state.position = { x: 88, y: 120 };
    const { manager, host, mounted, state: s } = setup(state);

    manager.restore();

    expect(manager.current).toBe('forest');
    expect(mounted).toEqual(['forest']);
    expect(screens(host)).toEqual(['forest']);
    expect(s.position).toEqual({ x: 88, y: 120 });
  });

  it('going from the forest to the Home Garden destroys the forest and mounts the garden at its spawn', () => {
    const state = createDefaultState();
    state.started = true;
    state.screen = 'forest';
    const { manager, host, destroyed, state: s } = setup(state);
    manager.restore();

    manager.show('garden');

    expect(destroyed).toEqual(['forest']);
    expect(manager.current).toBe('garden');
    expect(screens(host)).toEqual(['garden']);
    expect(s.screen).toBe('garden');
    expect(s.position).toEqual(SPAWNS.garden);
  });
});
