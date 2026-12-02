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
