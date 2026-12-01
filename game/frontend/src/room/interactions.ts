import type { GameState } from './gameState';
import type { LootItem, Room, RoomObject } from './types';

export interface TextResult {
  text: string;
}

export interface LootResult {
  items: LootItem[];
  empty: boolean;
}

function getObject(room: Room, objectId: string): RoomObject {
  const object = room.objects.find((o) => o.id === objectId);
  if (!object) throw new Error(`Unknown object: ${objectId}`);
  return object;
}

const searchEntry = (o: RoomObject) => `Searched ${o.name}`;

/** An object has nothing left when it has no loot or was already looted. */
export function isEmpty(room: Room, state: GameState, objectId: string): boolean {
  const object = getObject(room, objectId);
  return object.loot.length === 0 || state.looted.has(object.id);
}

export function inspect(room: Room, state: GameState, objectId: string): TextResult {
  const object = getObject(room, objectId);
  state.journal.push(`Inspected ${object.name}`);
  return { text: object.inspect };
}

export function search(room: Room, state: GameState, objectId: string): TextResult {
  const object = getObject(room, objectId);
  state.journal.push(searchEntry(object));
  return { text: object.search };
}

/** Takes the object's loot once, and only after it has been searched. */
export function loot(room: Room, state: GameState, objectId: string): LootResult {
  const object = getObject(room, objectId);
  if (isEmpty(room, state, objectId)) return { items: [], empty: true };
  if (!state.journal.includes(searchEntry(object))) return { items: [], empty: false };

  const items = object.loot.map((i) => ({ ...i }));
  state.inventory.push(...items);
  state.looted.add(object.id);
  state.journal.push(`Looted ${object.name}: ${items.map((i) => i.name).join(', ')}`);
  return { items, empty: true };
}
