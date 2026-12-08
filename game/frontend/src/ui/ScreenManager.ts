import type { GameState, ScreenId, StateStore } from '../room/gameState';
import type { Point } from '../room/types';

export interface ScreenHandle {
  root: HTMLElement;
  /** Called right after the root is attached to the host, so sizes can be re-measured. */
  refresh?(): void;
  /** Stops timers, listeners, overlays and Phaser games the screen owns. */
  destroy(): void;
}

export interface ScreenContext {
  state: GameState;
  goTo(id: ScreenId): void;
}

export interface ScreenManagerOptions {
  host: HTMLElement;
  store: StateStore;
  /** Where the boy stands when he arrives on each screen. */
  spawns: Record<ScreenId, Point>;
  screens: Record<ScreenId, (ctx: ScreenContext) => ScreenHandle>;
}

export interface ScreenManager {
  readonly current: ScreenId | null;
  /** Mounts the screen saved in the state, keeping the saved position. */
  restore(): void;
  /** Switches screen: the boy arrives at that screen's spawn and the state is saved. */
  show(id: ScreenId): void;
  /** Destroys the mounted screen, if any, and leaves no screen mounted. */
  clear(): void;
}

/** Owns which game screen is mounted: one at a time, the old one is destroyed and removed first. */
export function createScreenManager(options: ScreenManagerOptions): ScreenManager {
  const { host, store, spawns, screens } = options;
  let current: ScreenId | null = null;
  let handle: ScreenHandle | null = null;

  const unmount = () => {
    if (!handle) return;
    const old = handle;
    handle = null;
    try {
      old.destroy();
    } finally {
      old.root.remove();
    }
  };

  const mount = (id: ScreenId) => {
    unmount();
    current = id;
    handle = screens[id]({ state: store.state, goTo: show });
    host.prepend(handle.root);
    handle.refresh?.();
  };

  function show(id: ScreenId): void {
    if (id === current) return;
    store.update((s) => {
      s.screen = id;
      s.position = { ...spawns[id] };
    });
    mount(id);
  }

  return {
    get current() {
      return current;
    },
    restore() {
      // A saved outside view mounts the room underneath; main reopens the outside view over it.
      // A saved village or forest has no scene yet, so it also mounts the room.
      const saved = store.state.screen;
      mount(saved === 'outside' || saved === 'village' || saved === 'forest' ? 'room' : saved);
    },
    show,
    clear() {
      unmount();
      current = null;
    },
  };
}
