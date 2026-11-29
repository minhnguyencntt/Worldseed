import { create } from 'zustand';
import { createInitialState } from '@game/state/gameState';
import type { GameState } from '@game/state/types';
import { scene, world } from '../runtime/content';
import { notifySession } from '../runtime/sessionAutosave';
import { readSession } from '../runtime/sessionSnapshot';
import { useSessionStore } from './sessionStore';
import { useUiStore } from './uiStore';

export interface GameStoreState {
  state: GameState | null;
  focusedObjectId: string | null;
  setState: (updater: (prev: GameState) => GameState) => void;
  init: (s: GameState) => void;
  hydrate: () => void;
  setFocusedObject: (id: string | null) => void;
}

/**
 * Shared game-state source of truth. `init` seeds the state once (no-op when already set);
 * `setState` applies an updater to the current non-null state (no-op before init).
 * `hydrate` replaces the state with the saved session or a fresh initial state. Every state
 * change made through `setState` notifies the session autosaver, which persists it after a
 * quiet period or on page hide.
 */
export const useGameStore = create<GameStoreState>()((set, get) => ({
  state: null,
  focusedObjectId: null,
  setState: (updater) => {
    const prev = get().state;
    if (prev === null) {
      return;
    }
    const next = updater(prev);
    set({ state: next });
    notifySession();
  },
  init: (s) => {
    if (get().state === null) {
      set({ state: s });
    }
  },
  hydrate: () => {
    const session = readSession();
    if (session === null) {
      useSessionStore.getState().reset();
      set({ state: createInitialState(world, scene), focusedObjectId: null });
      return;
    }
    useSessionStore.getState().setSession({
      started: session.started,
      boy: session.boy,
      storyLog: session.storyLog,
      story: session.story,
      openTab: session.openTab,
      panelCollapsed: session.panelCollapsed,
    });
    useUiStore.setState({ soundEnabled: session.soundEnabled });
    set({ state: session.state, focusedObjectId: null });
  },
  setFocusedObject: (id) => {
    set({ focusedObjectId: id });
  },
}));
