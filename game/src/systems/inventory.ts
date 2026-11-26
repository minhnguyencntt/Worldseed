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

export const INVENTORY_CAPACITY = 8;

export function isInventoryFull(state: GameState): boolean {
  return state.inventory.length >= INVENTORY_CAPACITY;
}

export function freeSlots(state: GameState): number {
  return Math.max(0, INVENTORY_CAPACITY - state.inventory.length);
}

export function itemCount(state: GameState): number {
  return state.inventory.length;
}
