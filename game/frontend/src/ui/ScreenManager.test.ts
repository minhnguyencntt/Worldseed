// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createScreenManager, type ScreenHandle } from './ScreenManager';
import { createDefaultState, loadState, saveState, type GameState, type ScreenId, type StateStore } from '../room/gameState';

// Wraps a state object as a store, keeping the same object so tests can read it directly.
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

const SPAWNS = { room: { x: 40, y: 50 }, garden: { x: 165, y: 65 }, forest: { x: 160, y: 130 } };

function setup(state: GameState = createDefaultState()) {
  const host = document.createElement('div');
  document.body.replaceChildren(host);
  const destroyed: ScreenId[] = [];
  const mounted: ScreenId[] = [];
  const timers: Record<string, number> = {};
  const tick = { room: vi.fn(), garden: vi.fn(), forest: vi.fn() };
  const make = (id: ScreenId) => (): ScreenHandle => {
    mounted.push(id);
    const root = document.createElement('main');
    root.setAttribute('data-screen', id);
    const hud = document.createElement('div');
    hud.className = 'hud';
    root.appendChild(hud);
    timers[id] = window.setInterval(tick[id], 100);
    return {
      root,
      destroy: () => {
        destroyed.push(id);
        window.clearInterval(timers[id]);
      },
    };
  };
  const manager = createScreenManager({
    host,
    store: storeOf(state),
    spawns: SPAWNS,
    screens: { room: make('room'), garden: make('garden'), forest: make('forest') },
  });
  return { host, state, manager, destroyed, mounted, tick };
}

const screens = (host: HTMLElement) =>
  [...host.querySelectorAll('[data-screen]')].map((e) => e.getAttribute('data-screen'));

beforeEach(() => {
  localStorage.clear();
  vi.useRealTimers();
});

describe('ScreenManager switching', () => {
  it('shows the saved screen on start', () => {
    const { host, manager } = setup();
    manager.restore();
    expect(manager.current).toBe('room');
    expect(screens(host)).toEqual(['room']);
  });

  it('GO OUTSIDE opens the garden with the boy at the cottage door', () => {
    const { host, manager, state } = setup();
    manager.restore();
    manager.show('garden');
    expect(manager.current).toBe('garden');
    expect(screens(host)).toEqual(['garden']);
    expect(state.screen).toBe('garden');
    expect(state.position).toEqual(SPAWNS.garden);
  });

  it('going back inside shows the room with the boy by the door', () => {
    const { host, manager, state } = setup();
    manager.restore();
    manager.show('garden');
    manager.show('room');
    expect(screens(host)).toEqual(['room']);
    expect(state.screen).toBe('room');
    expect(state.position).toEqual(SPAWNS.room);
  });

  it('a screen can switch via the goTo it is given', () => {
    const host = document.createElement('div');
    document.body.replaceChildren(host);
    let goTo: (id: ScreenId) => void = () => {};
    const manager = createScreenManager({
      host,
      store: storeOf(createDefaultState()),
      spawns: SPAWNS,
      screens: {
        room: (ctx) => {
          goTo = ctx.goTo;
          const root = document.createElement('main');
          root.setAttribute('data-screen', 'room');
          return { root, destroy() {} };
        },
        garden: () => {
          const root = document.createElement('main');
          root.setAttribute('data-screen', 'garden');
          return { root, destroy() {} };
        },
        forest: () => {
          const root = document.createElement('main');
          root.setAttribute('data-screen', 'forest');
          return { root, destroy() {} };
        },
      },
    });
    manager.restore();
    goTo('garden');
    expect(manager.current).toBe('garden');
    expect(screens(host)).toEqual(['garden']);
  });

  it('showing the same screen again does not duplicate it', () => {
    const { host, manager, mounted } = setup();
    manager.restore();
    manager.show('room');
    expect(screens(host)).toEqual(['room']);
    expect(host.querySelectorAll('.hud')).toHaveLength(1);
    expect(mounted.filter((m) => m === 'room').length).toBeLessThanOrEqual(2);
  });
});

describe('ScreenManager cleanup', () => {
  it('destroys and removes the old screen, leaving one HUD', () => {
    const { host, manager, destroyed } = setup();
    manager.restore();
    manager.show('garden');
    expect(destroyed).toContain('room');
    expect(host.querySelector('[data-screen="room"]')).toBeNull();
    expect(host.querySelectorAll('.hud')).toHaveLength(1);
  });

  it('stops the old screen timers', () => {
    vi.useFakeTimers();
    const { manager, tick } = setup();
    manager.restore();
    vi.advanceTimersByTime(250);
    const before = tick.room.mock.calls.length;
    expect(before).toBeGreaterThan(0);
    manager.show('garden');
    vi.advanceTimersByTime(1000);
    expect(tick.room.mock.calls.length).toBe(before);
    expect(tick.garden).toHaveBeenCalled();
  });

  it('survives rapid switching with one screen and one destroy per mount', () => {
    const { host, manager, destroyed, mounted } = setup();
    manager.restore();
    for (let i = 0; i < 10; i++) manager.show(i % 2 ? 'room' : 'garden');
    expect(host.querySelectorAll('[data-screen]')).toHaveLength(1);
    expect(host.querySelectorAll('.hud')).toHaveLength(1);
    expect(destroyed.length).toBe(mounted.length - 1);
  });
});

describe('ScreenManager persistence', () => {
  it('saves the screen and position through the existing storage path', () => {
    const { manager } = setup();
    manager.restore();
    manager.show('garden');
    const saved = loadState();
    expect(saved.screen).toBe('garden');
    expect(saved.position).toEqual(SPAWNS.garden);
  });

  it('restores the garden after reload with position, inventory and journal', () => {
    const state = createDefaultState();
    state.screen = 'garden';
    state.position = { x: 100, y: 120 };
    state.inventory = [{ id: 'k', name: 'Key', description: 'A key', icon: 'key' }];
    state.looted = new Set(['k']);
    state.journal = ['Found a key'];
    saveState(state);

    const reloaded = setup(loadState());
    reloaded.manager.restore();
    expect(reloaded.manager.current).toBe('garden');
    expect(screens(reloaded.host)).toEqual(['garden']);
    expect(reloaded.state.position).toEqual({ x: 100, y: 120 });
    expect(reloaded.state.inventory.map((i) => i.id)).toEqual(['k']);
    expect([...reloaded.state.looted]).toEqual(['k']);
    expect(reloaded.state.journal).toEqual(['Found a key']);
  });

  it('restores the room after reload and keeps state across a switch', () => {
    const first = setup();
    first.manager.restore();
    first.state.inventory.push({ id: 'a', name: 'A', description: 'd', icon: 'i' });
    first.state.journal.push('Entry');
    first.manager.show('garden');
    first.manager.show('room');

    const reloaded = setup(loadState());
    reloaded.manager.restore();
    expect(reloaded.manager.current).toBe('room');
    expect(screens(reloaded.host)).toEqual(['room']);
    expect(reloaded.state.inventory.map((i) => i.id)).toEqual(['a']);
    expect(reloaded.state.journal).toEqual(['Entry']);
    expect(reloaded.state.position).toEqual(SPAWNS.room);
  });

  it('restore keeps the saved position instead of moving to the door', () => {
    const state = createDefaultState();
    state.position = { x: 90, y: 100 };
    const { manager } = setup(state);
    manager.restore();
    expect(state.position).toEqual({ x: 90, y: 100 });
  });
});

describe('ScreenManager attaches before sizing', () => {
  const build = (state: GameState) => {
    const host = document.createElement('div');
    document.body.replaceChildren(host);
    const log: { id: ScreenId; connected: boolean; parent: Element | null }[] = [];
    const make = (id: ScreenId) => (): ScreenHandle => {
      const root = document.createElement('main');
      root.setAttribute('data-screen', id);
      return {
        root,
        destroy: () => {},
        refresh: () => log.push({ id, connected: root.isConnected, parent: root.parentElement }),
      } as ScreenHandle;
    };
    const manager = createScreenManager({
      host,
      store: storeOf(state),
      spawns: SPAWNS,
      screens: { room: make('room'), garden: make('garden'), forest: make('forest') },
    });
    return { host, manager, log };
  };

  it('refreshes the screen after its root is attached when GO OUTSIDE shows the garden', () => {
    const { host, manager, log } = build(createDefaultState());
    manager.restore();
    manager.show('garden');
    const g = log.filter((l) => l.id === 'garden');
    expect(g).toHaveLength(1);
    expect(g[0].connected).toBe(true);
    expect(g[0].parent).toBe(host);
  });

  it('refreshes the screen after its root is attached when restoring a saved garden', () => {
    const state = createDefaultState();
    state.screen = 'garden';
    const { host, manager, log } = build(state);
    manager.restore();
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ id: 'garden', connected: true });
    expect(log[0].parent).toBe(host);
  });

  it('refreshes each screen once per mount', () => {
    const { manager, log } = build(createDefaultState());
    manager.restore();
    manager.show('garden');
    manager.show('room');
    expect(log.map((l) => l.id)).toEqual(['room', 'garden', 'room']);
  });
});
