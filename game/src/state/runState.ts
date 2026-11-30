import { addItem } from '../systems/inventory';
import type { GameState } from './types';

export type RunState = GameState & { takenItems: string[]; openedContainers: string[] };

export function withRunDefaults(state: GameState): RunState {
  return { ...state, takenItems: state.takenItems ?? [], openedContainers: state.openedContainers ?? [] };
}

// Records that a container was opened; each id is kept once.
export function openContainer(state: GameState, containerId: string): RunState {
  const run = withRunDefaults(state);
  if (run.openedContainers.includes(containerId)) return run;
  return { ...run, openedContainers: [...run.openedContainers, containerId] };
}

// Moves an item from a container into the inventory (existing inventory rule) and records it as taken.
export function takeItem(state: GameState, _containerId: string, itemId: string): RunState {
  const run = withRunDefaults(state);
  if (run.takenItems.includes(itemId)) return run;
  const next = addItem(run, itemId);
  // A full inventory leaves the item in the container.
  if (!next.inventory.includes(itemId)) return run;
  return { ...withRunDefaults(next), takenItems: [...run.takenItems, itemId] };
}
