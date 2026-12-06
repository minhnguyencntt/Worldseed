export interface LootItem {
  id: string;
  name: string;
  description: string;
  /** Name of the icon art, never text baked into an image. */
  icon: string;
  /** A coin find: looting adds this amount to the purse instead of adding an inventory item. */
  coins?: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface BlockedArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** LOOK UNDER on an object: gives its item once, apart from the object's loot. */
export interface LookUnder {
  item: LootItem;
  /** The boy's short line each time LOOK UNDER is chosen, the first time too. */
  line: string;
  /** The boy's short line once the item has been taken. */
  emptyLine: string;
}

/** OPEN on an object: the boy's short line each time it is opened. The first opening is journaled. */
export interface Opening {
  line: string;
}

export interface RoomObject {
  id: string;
  name: string;
  position: Point;
  inspect: string;
  /** What INSPECT says once the loot is taken; the general line is used when absent. */
  inspectEmpty?: string;
  search: string;
  /** What SEARCH says once the loot is taken; the general line is used when absent. */
  searchEmpty?: string;
  loot: LootItem[];
  /**
   * Present only on objects whose loot is also given by SEARCH, the first time either is used.
   * LOOT then needs no SEARCH first on these objects.
   */
  lootOnSearch?: boolean;
  /** Present only on objects that offer LOOK UNDER. */
  lookUnder?: LookUnder;
  /** Present only on objects that can be opened. */
  open?: Opening;
  /** For a gate: the id of the room it leads to. */
  target?: string;
}

export interface Room {
  id: string;
  name: string;
  width: number;
  height: number;
  objects: RoomObject[];
  blocked: BlockedArea[];
  /** Where the boy appears when he enters the room. */
  spawn?: Point;
}
