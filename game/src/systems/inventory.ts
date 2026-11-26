import type { GameState } from '../state/types';

export function addItem(state: GameState, item: string): GameState {
  if (isInventoryFull(state)) {
    return state;
  }
  if (state.inventory.includes(item)) {
    return state;
  }
  return { ...state, inventory: [...state.inventory, item] };
}

export function removeItem(state: GameState, item: string): GameState {
  return { ...state, inventory: state.inventory.filter((i) => i !== item) };
}

export function hasItem(state: GameState, item: string): boolean {
  return state.inventory.includes(item);
}

export function isInventoryFull(state: GameState): boolean {
  return state.inventory.length >= 8;
}

export function freeSlots(state: GameState): number {
  return Math.max(0, 8 - state.inventory.length);
}
