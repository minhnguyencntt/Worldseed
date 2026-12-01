export interface LootItem {
  id: string;
  name: string;
  description: string;
  /** Name of the icon art, never text baked into an image. */
  icon: string;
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
  search: string;
  loot: LootItem[];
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
