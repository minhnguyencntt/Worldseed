import { deserializeState, serializeState } from './persistence';
import { withRunDefaults, type RunState } from './runState';
import type { GameState } from './types';

export function serializeRun(state: GameState): string {
  return serializeState(withRunDefaults(state));
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

// Older saves lack takenItems and openedContainers; each defaults to [].
export function loadRun(json: string): RunState {
  const state = deserializeState(json);
  return { ...state, takenItems: strings(state.takenItems), openedContainers: strings(state.openedContainers) };
}
