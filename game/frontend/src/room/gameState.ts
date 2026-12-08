import type { LootItem, Point } from './types';
import { boysRoom } from './rooms/boysRoom';
import { winterRoom } from './rooms/winterRoom';
import { payQuestRewards } from './quests';

/** The Backpack object in the boy's room, which gives the seed once by SEARCH or LOOT. */
const BACKPACK_OBJECT_ID = 'backpack';

/** Whether the soil patch is empty or has a seed planted in it. */
export const PATCH_STATES = ['empty', 'planted'] as const;
export type PatchState = (typeof PATCH_STATES)[number];

/** Ids of the worlds the boy can be in. Unknown or missing ids on load fall back to the first room. */
export const WORLD_IDS = [boysRoom.id, winterRoom.id] as const;
export type WorldId = (typeof WORLD_IDS)[number];

/** localStorage key holding the saved game. */
export const STORAGE_KEY = 'worldseed.gameState.v1';

/** Bump when the saved shape changes; older or unversioned saves load as a fresh game. */
export const STATE_VERSION = 2;

/** Screens a save can name. 'outside' is the LOOK OUTSIDE view over the room; it reopens on load. */
export const SCREEN_IDS = ['room', 'garden', 'village', 'outside', 'forest'] as const;
export type SavedScreen = (typeof SCREEN_IDS)[number];
/**
 * Screens the game mounts. The outside view is an overlay on the room, not a mounted screen.
 * The village is saved but has no mounted scene yet.
 */
export type ScreenId = Exclude<SavedScreen, 'outside' | 'village'>;

/** The outdoor screens the boy can go into the village from through its gate. */
export const VILLAGE_ENTRIES = ['home-garden', 'winter-garden'] as const;
export type VillageEntry = (typeof VILLAGE_ENTRIES)[number];
/** The entry an old save is taken to have used: the village return gate leads to the winter garden. */
export const DEFAULT_VILLAGE_ENTRY: VillageEntry = 'winter-garden';

const isVillageEntry = (v: unknown): v is VillageEntry => VILLAGE_ENTRIES.includes(v as VillageEntry);

export const FACINGS = ['up', 'down', 'left', 'right'] as const;
export type Facing = (typeof FACINGS)[number];

/** Minimal storage surface, so tests can pass an in-memory fake. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface GameState {
  /** Whether the boy's story has begun. */
  started: boolean;
  /** The world the boy is in; `position` is in that world's coordinates. */
  world: WorldId;
  /** Screen the boy is on; `position` is his position on that screen. */
  screen: SavedScreen;
  position: Point;
  facing: Facing;
  /** Whether the boy's room door is unlocked. */
  doorUnlocked: boolean;
  /** The dialogue line currently shown, empty when none. */
  dialogueLine: string;
  looted: Set<string>;
  /** Objects whose LOOK UNDER item was taken. Kept apart from `looted`; missing in old saves means none. */
  lookedUnder: Set<string>;
  /** Objects whose OPEN line has been journaled. Missing in old saves means none opened yet. */
  opened: Set<string>;
  inventory: LootItem[];
  /** Coins the boy carries. Coin finds add to it; shops spend from it. */
  purse: number;
  /** Parcels the boy has picked up on the snow job. Missing or invalid in old saves means 0. */
  parcels: number;
  journal: string[];
  /** The soil patch: 'planted' once a seed is put in it. */
  patch: PatchState;
  /** The flower pot: 'planted' once the seed is put in it. Missing in old saves means empty. */
  pot: PatchState;
  /** Whether the boy has opened the Backpack. Until he does, the Backpack marker can lead him to the seed. */
  backpackOpened: boolean;
  /** Whether the garden sprout of the current planting has been watered. Planting and harvesting clear it. Missing in old saves means not watered. */
  watered: boolean;
  /** Whether the soil patch has been harvested for a carrot at least once. Each harvest empties the patch. Missing in old saves means not harvested. */
  harvested: boolean;
  /** Whether the boy has built the snowman at the winter garden snowman spot. Missing in old saves means not built. */
  snowmanBuilt: boolean;
  /** Whether the boy has asked the neighbour about the long road. Missing in old saves means not asked. */
  askedAboutRoad: boolean;
  /** Home garden looks so far. Even means the next look is rainy, odd means sunny. Missing in old saves means 0. */
  weatherTurn: number;
  /** Whether the boy has followed the green mark on the map. Missing in old saves means not followed. */
  mapMarkFollowed: boolean;
  /** Ids of the quests whose coins were paid into the purse. Missing in old saves means none paid. */
  questsPaid: Set<string>;
  /** The outdoor screen the boy entered the village from. Missing in old saves means the winter garden. */
  villageFrom: VillageEntry;
  /** Whether the boy has handed the ranger three carrots for the compass. Missing in old saves means not handed over. */
  rangerHandedOver: boolean;
}

/** The boy's default spawn: free cell, clear of the bird region and blocked areas. */
export const DEFAULT_SPAWN: Point = { x: 160, y: 130 };

/**
 * Whether the Backpack button shows its marker: the Backpack is not opened yet, the seed is held
 * and the soil patch is still empty. Derived from the state, so it is never saved on its own.
 */
export function backpackMarkerShown(state: GameState): boolean {
  return (
    !state.backpackOpened &&
    state.patch === 'empty' &&
    state.inventory.some((i) => i.id === 'seed')
  );
}

/** The object the boy looks under to find the map. Its LOOK UNDER is saved in `lookedUnder`. */
const MAP_OBJECT_ID = 'bed';

/**
 * Whether the green path in the Green Forest is open: the boy has the map (taken from under the
 * bed, saved in `lookedUnder`) and has asked the neighbour about the long road. Derived from those
 * saved facts, so it stays open after the map is used or removed from the inventory.
 */
export function greenPathOpen(state: GameState): boolean {
  return state.lookedUnder.has(MAP_OBJECT_ID) && state.askedAboutRoad;
}

/**
 * Coins an old save's plain 'coins' inventory item counts for when migrated into the purse.
 * Old saves never recorded an amount, so each item counts as one coin.
 */
const OLD_COIN_ITEM_AMOUNT = 1;

export function createDefaultState(): GameState {
  return {
    started: false,
    world: boysRoom.id,
    screen: 'room',
    position: { ...DEFAULT_SPAWN },
    facing: 'down',
    doorUnlocked: false,
    dialogueLine: '',
    looted: new Set<string>(),
    lookedUnder: new Set<string>(),
    opened: new Set<string>(),
    inventory: [],
    purse: 0,
    parcels: 0,
    journal: [],
    patch: 'empty',
    pot: 'empty',
    backpackOpened: false,
    watered: false,
    harvested: false,
    snowmanBuilt: false,
    askedAboutRoad: false,
    weatherTurn: 0,
    mapMarkFollowed: false,
    questsPaid: new Set<string>(),
    villageFrom: DEFAULT_VILLAGE_ENTRY,
    rangerHandedOver: false,
  };
}

/**
 * Journal lines the game writes only when the boy has been outside (going out, unlocking the
 * door, or looking out). A locked-door try is deliberately not here.
 */
const OUTSIDE_JOURNAL_LINES = new Set([
  'Stepped outside',
  'Unlocked the door',
  'Looked out of the door',
]);

/** Whether a journal shows the boy has been outside. */
const journalShowsOutside = (journal: string[]): boolean =>
  journal.some((line) => OUTSIDE_JOURNAL_LINES.has(line) || /garden/i.test(line));

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isString = (v: unknown): v is string => typeof v === 'string';

const isBoolean = (v: unknown): v is boolean => typeof v === 'boolean';

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

const isNonNegativeInteger = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;

const isScreenId = (v: unknown): v is SavedScreen => SCREEN_IDS.includes(v as SavedScreen);

const isFacing = (v: unknown): v is Facing => FACINGS.includes(v as Facing);

const isWorldId = (v: unknown): v is WorldId => WORLD_IDS.includes(v as WorldId);

const isPatchState = (v: unknown): v is PatchState => PATCH_STATES.includes(v as PatchState);

function isLootItem(v: unknown): v is LootItem {
  return (
    isObject(v) &&
    isString(v.id) &&
    isString(v.name) &&
    isString(v.description) &&
    isString(v.icon)
  );
}

/** localStorage when it is reachable; undefined in private mode or outside a browser. */
function defaultStorage(): StorageLike | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

/** Writes the state. Storage errors are ignored so play continues without saving. */
export function saveState(state: GameState, storage: StorageLike | undefined = defaultStorage()): void {
  try {
    const data = {
      version: STATE_VERSION,
      started: state.started,
      world: state.world,
      screen: state.screen,
      position: { x: state.position.x, y: state.position.y },
      facing: state.facing,
      doorUnlocked: state.doorUnlocked,
      dialogueLine: state.dialogueLine,
      looted: [...state.looted],
      lookedUnder: [...state.lookedUnder],
      opened: [...state.opened],
      inventory: state.inventory,
      purse: state.purse,
      parcels: state.parcels,
      journal: state.journal,
      patch: state.patch,
      pot: state.pot,
      backpackOpened: state.backpackOpened,
      watered: state.watered,
      harvested: state.harvested,
      snowmanBuilt: state.snowmanBuilt,
      askedAboutRoad: state.askedAboutRoad,
      weatherTurn: state.weatherTurn,
      mapMarkFollowed: state.mapMarkFollowed,
      questsPaid: [...state.questsPaid],
      villageFrom: state.villageFrom,
      rangerHandedOver: state.rangerHandedOver,
    };
    storage?.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // storage unavailable or full: ignore
  }
}

/** Deletes the saved game. Storage errors are ignored. */
export function resetState(storage: StorageLike | undefined = defaultStorage()): void {
  try {
    storage?.removeItem(STORAGE_KEY);
  } catch {
    // storage unavailable: ignore
  }
}

interface LoadResult {
  state: GameState;
  /** Whether loading paid any quest reward that the save had not recorded as paid. */
  paidOnLoad: boolean;
}

const freshLoad = (): LoadResult => ({ state: createDefaultState(), paidOnLoad: false });

/** Reads the saved game and applies the quest reward rule to it. See loadState. */
function readSavedState(storage: StorageLike | undefined): LoadResult {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (typeof raw !== 'string') return freshLoad();
    const data: unknown = JSON.parse(raw);
    if (!isObject(data) || data.version !== STATE_VERSION) return freshLoad();

    const {
      started,
      world,
      screen,
      position,
      facing,
      doorUnlocked,
      dialogueLine,
      looted,
      lookedUnder,
      opened,
      inventory,
      purse,
      parcels,
      journal,
      patch,
      pot,
      backpackOpened,
      watered,
      harvested,
      snowmanBuilt,
      askedAboutRoad,
      weatherTurn,
      mapMarkFollowed,
      questsPaid,
      villageFrom,
      rangerHandedOver,
    } = data;
    if (!isBoolean(started)) return freshLoad();
    // Saves from before the world field, or with an unknown world, are in the first room.
    const loadedWorld: WorldId = isWorldId(world) ? world : boysRoom.id;
    if (!isScreenId(screen)) return freshLoad();
    if (!isObject(position) || !isNumber(position.x) || !isNumber(position.y)) {
      return freshLoad();
    }
    if (!isFacing(facing)) return freshLoad();
    if (doorUnlocked !== undefined && !isBoolean(doorUnlocked)) return freshLoad();
    if (!isString(dialogueLine)) return freshLoad();
    if (!Array.isArray(looted) || !looted.every(isString)) return freshLoad();
    // Saves from before LOOK UNDER have no lookedUnder; nothing has been taken from under anything yet.
    if (lookedUnder !== undefined && (!Array.isArray(lookedUnder) || !lookedUnder.every(isString))) {
      return freshLoad();
    }
    // Saves from before OPEN have no opened list; no window has been opened yet.
    if (opened !== undefined && (!Array.isArray(opened) || !opened.every(isString))) {
      return freshLoad();
    }
    if (!Array.isArray(inventory) || !inventory.every(isLootItem)) return freshLoad();
    // Saves from before the purse field have no purse; their coins are counted below.
    if (purse !== undefined && !isNonNegativeInteger(purse)) return freshLoad();
    if (!Array.isArray(journal) || !journal.every(isString)) return freshLoad();
    // Saves from before the patch field have no patch; it loads as empty and the inventory is kept.
    if (patch !== undefined && !isPatchState(patch)) return freshLoad();
    // Saves from before the pot field have no pot; it loads as empty and the garden is kept.
    if (pot !== undefined && !isPatchState(pot)) return freshLoad();
    // Saves from before the backpack field have none; the Backpack counts as not opened yet.
    if (backpackOpened !== undefined && !isBoolean(backpackOpened)) return freshLoad();
    // Saves from before the watering rule have no watered value; the sprout loads as not watered.
    if (watered !== undefined && !isBoolean(watered)) return freshLoad();
    // Saves from before the harvest have no harvested value; the soil patch loads as not harvested.
    if (harvested !== undefined && !isBoolean(harvested)) return freshLoad();
    // Saves from before the snowman have no snowmanBuilt; the snowman loads as not built.
    if (snowmanBuilt !== undefined && !isBoolean(snowmanBuilt)) return freshLoad();
    // Saves from before the neighbour rule have no askedAboutRoad; the neighbour loads as not asked.
    if (askedAboutRoad !== undefined && !isBoolean(askedAboutRoad)) return freshLoad();
    // Saves from before the weather rule have no weatherTurn; the next home garden look is rainy.
    if (weatherTurn !== undefined && !isNonNegativeInteger(weatherTurn)) return freshLoad();
    // Saves from before the green mark have no mapMarkFollowed; the mark loads as not followed.
    if (mapMarkFollowed !== undefined && !isBoolean(mapMarkFollowed)) return freshLoad();
    // Saves from before the quest chain have no questsPaid; no quest reward is recorded as paid yet.
    if (questsPaid !== undefined && (!Array.isArray(questsPaid) || !questsPaid.every(isString))) {
      return freshLoad();
    }
    // Saves from before the village entry record have none; the return gate leads to the winter garden.
    if (villageFrom !== undefined && !isVillageEntry(villageFrom)) return freshLoad();
    // Saves from before the ranger handover have no rangerHandedOver; the ranger loads as not handed over.
    if (rangerHandedOver !== undefined && !isBoolean(rangerHandedOver)) return freshLoad();

    // Migration: plain 'coins' inventory items from old saves move into the purse.
    const oldCoins = inventory.filter((i) => i.id === 'coins').length;
    const savedPurse = isNonNegativeInteger(purse) ? purse : 0;
    const migratedPurse = savedPurse + oldCoins * OLD_COIN_ITEM_AMOUNT;

    const state: GameState = {
      started,
      world: loadedWorld,
      screen,
      position: { x: position.x, y: position.y },
      facing,
      // Saves from before the door field: unlocked only if the boy is or was outside,
      // shown by the screen or by the journal. A locked-door try does not count.
      doorUnlocked: doorUnlocked ?? (screen !== 'room' || journalShowsOutside(journal)),
      dialogueLine,
      looted: new Set(looted),
      lookedUnder: new Set(lookedUnder ?? []),
      opened: new Set(opened ?? []),
      inventory: inventory.filter((i) => i.id !== 'coins').map((i) => ({ ...i })),
      purse: migratedPurse,
      // Saves from before the snow job have no parcels count; it loads as 0.
      parcels: isNonNegativeInteger(parcels) ? parcels : 0,
      journal: [...journal],
      patch: isPatchState(patch) ? patch : 'empty',
      pot: isPatchState(pot) ? pot : 'empty',
      backpackOpened: backpackOpened === true,
      watered: watered === true,
      harvested: harvested === true,
      snowmanBuilt: snowmanBuilt === true,
      askedAboutRoad: askedAboutRoad === true,
      weatherTurn: isNonNegativeInteger(weatherTurn) ? weatherTurn : 0,
      mapMarkFollowed: mapMarkFollowed === true,
      questsPaid: new Set(questsPaid ?? []),
      villageFrom: isVillageEntry(villageFrom) ? villageFrom : DEFAULT_VILLAGE_ENTRY,
      rangerHandedOver: rangerHandedOver === true,
    };
    // A save that holds the seed, or has planted it, has had the Backpack's seed: the Backpack counts as emptied.
    if (state.inventory.some((i) => i.id === 'seed') || state.patch === 'planted' || state.pot === 'planted') {
      state.looted.add(BACKPACK_OBJECT_ID);
    }
    // Old steps are paid here, once: the record in questsPaid stops any later load from paying again.
    const paidOnLoad = payQuestRewards(state);
    return { state, paidOnLoad };
  } catch {
    return freshLoad();
  }
}

/**
 * Reads the saved game. Missing, old-version, unparsable or wrongly-shaped data
 * returns a fresh game. Never throws; always returns a new object. Quest steps the save has
 * completed but not paid are paid on this load (see quests.ts).
 */
export function loadState(storage: StorageLike | undefined = defaultStorage()): GameState {
  return readSavedState(storage).state;
}

export interface StateStore {
  readonly state: GameState;
  /** Applies a change to the state and saves it. */
  update(change: (state: GameState) => void): void;
  /** Deletes the save and returns to a fresh game. */
  reset(): void;
}

/** Holds the current state and saves it on every change. Nothing is written until a change happens. */
export function createStateStore(storage: StorageLike | undefined = defaultStorage()): StateStore {
  const loaded = readSavedState(storage);
  let current = loaded.state;
  // Rewards paid on load are written back, so the save records them and later loads pay nothing.
  if (loaded.paidOnLoad) saveState(current, storage);
  return {
    get state() {
      return current;
    },
    update(change) {
      change(current);
      payQuestRewards(current);
      saveState(current, storage);
    },
    reset() {
      resetState(storage);
      current = createDefaultState();
    },
  };
}
