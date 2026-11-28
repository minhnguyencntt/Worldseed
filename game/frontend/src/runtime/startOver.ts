import { createInitialState } from '@game/state/gameState';
import { useGameStore } from '../store/gameStore';
import { useSessionStore } from '../store/sessionStore';
import { useUiStore } from '../store/uiStore';
import { scene, world } from './content';
import { cancelPendingAutosave } from './sessionAutosave';
import { SESSION_KEY } from './sessionSnapshot';
import { play } from './sfx';
import { playStartOver } from './startOverSound';
import { STORAGE_KEY } from './storage';

const DEFAULT_SOUND_ENABLED = true;

function removeKey(key: string): void {
  try {
    globalThis.localStorage?.removeItem(key);
  } catch {
    // Storage may be unavailable; the reset continues and the key stays unread.
  }
}

/**
 * Starts the run over: resets the game and session stores to their defaults, cancels any
 * pending autosave, then removes both saved keys so no write lands afterwards. The store
 * resets use the raw zustand setters, so they do not schedule an autosave themselves.
 * Never throws.
 */
export function startOver(): void {
  try {
    // Read the mute flag before the reset below restores soundEnabled to its default.
    playStartOver(play, useUiStore.getState().soundEnabled);
    // Raw zustand setState, not the store's setState/init: init is a no-op once state is set,
    // and the store's setState would notify the autosaver.
    useGameStore.setState({
      state: createInitialState(world, scene),
      focusedObjectId: null,
    });
    useSessionStore.getState().reset();
    useUiStore.setState({ soundEnabled: DEFAULT_SOUND_ENABLED });
    cancelPendingAutosave();
    removeKey(SESSION_KEY);
    removeKey(STORAGE_KEY);
  } catch {
    // Start over must never throw into the header click handler.
  }
}
