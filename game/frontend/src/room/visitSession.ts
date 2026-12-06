import { createStateStore, type StateStore, type StorageLike } from './gameState';

/** A storage that lives only in memory. Nothing written to it reaches browser storage. */
function createMemoryStorage(): StorageLike {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, String(value));
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

/**
 * Creates a visit game: a fresh started game in the room, held only in memory. It never
 * reads or writes the player's saved game, because it uses its own in-memory storage and
 * never the browser's. Visit changes go through the returned store like normal changes do.
 */
export function createVisitGame(): StateStore {
  const store = createStateStore(createMemoryStorage());
  store.update((s) => {
    s.started = true;
    s.screen = 'room';
  });
  return store;
}
