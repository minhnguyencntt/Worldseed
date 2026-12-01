import type { LootItem, Point } from './types';

export const STORAGE_KEY = 'worldseed.gameState.v1';

export const SCREEN_IDS = ['room', 'garden'] as const;
export type ScreenId = (typeof SCREEN_IDS)[number];

const isScreenId = (v: unknown): v is ScreenId => SCREEN_IDS.includes(v as ScreenId);

export interface GameState {
  /** Screen the boy is on; `position` is his position on that screen. */
  screen: ScreenId;
  position: Point;
  looted: Set<string>;
  inventory: LootItem[];
  journal: string[];
}

/** The boy's default spawn: free cell, clear of the bird region and blocked areas. */
export const DEFAULT_SPAWN: Point = { x: 160, y: 130 };

export function createDefaultState(): GameState {
  return {
    screen: 'room',
    position: { ...DEFAULT_SPAWN },
    looted: new Set<string>(),
    inventory: [],
    journal: [],
  };
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isString = (v: unknown): v is string => typeof v === 'string';

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function isLootItem(v: unknown): v is LootItem {
  return (
    isObject(v) &&
    isString(v.id) &&
    isString(v.name) &&
    isString(v.description) &&
    isString(v.icon)
  );
}

export function saveState(state: GameState): void {
  try {
    const data = {
      screen: state.screen,
      position: { x: state.position.x, y: state.position.y },
      looted: [...state.looted],
      inventory: state.inventory,
      journal: state.journal,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // storage unavailable: ignore
  }
}

export function loadState(): GameState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null || raw === undefined) return createDefaultState();
    const data: unknown = JSON.parse(raw);
    if (!isObject(data)) return createDefaultState();
    const { position, looted, inventory, journal } = data;
    if (!isObject(position) || !isNumber(position.x) || !isNumber(position.y)) {
      return createDefaultState();
    }
    if (!Array.isArray(looted) || !looted.every(isString)) return createDefaultState();
    if (!Array.isArray(inventory) || !inventory.every(isLootItem)) return createDefaultState();
    if (!Array.isArray(journal) || !journal.every(isString)) return createDefaultState();
    // Old-format or invalid screen: fall back to the room at its default spawn.
    const validScreen = isScreenId(data.screen);
    return {
      screen: validScreen ? (data.screen as ScreenId) : 'room',
      position: validScreen ? { x: position.x, y: position.y } : { ...DEFAULT_SPAWN },
      looted: new Set(looted),
      inventory: inventory.map((i) => ({ ...i })),
      journal: [...journal],
    };
  } catch {
    return createDefaultState();
  }
}
