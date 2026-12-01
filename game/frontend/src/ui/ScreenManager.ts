import { saveState, type GameState, type ScreenId } from '../room/gameState';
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
  state: GameState;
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
}

/** Owns which game screen is mounted: one at a time, the old one is destroyed and removed first. */
export function createScreenManager(options: ScreenManagerOptions): ScreenManager {
  const { host, state, spawns, screens } = options;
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
    handle = screens[id]({ state, goTo: show });
    host.prepend(handle.root);
    handle.refresh?.();
  };

  function show(id: ScreenId): void {
    if (id === current) return;
    state.screen = id;
    state.position = { ...spawns[id] };
    saveState(state);
    mount(id);
  }

  return {
    get current() {
      return current;
    },
    restore() {
      mount(state.screen);
    },
    show,
  };
}
