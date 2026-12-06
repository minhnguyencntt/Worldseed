import type { StateStore } from './gameState';
import { inspect, isEmpty, loot, lookUnder, openWindow, search } from './interactions';
import type { Room, RoomObject } from './types';

/** The actions a visitor may take on a room object, named as in the room interaction code. */
export type VisitorAction = 'inspect' | 'search' | 'loot' | 'lookUnder' | 'open';

/** One attempt by the visitor, as the diary records it. */
export interface DiaryEntry {
  objectId: string;
  action: VisitorAction;
  /** What the attempt gave, as text. Never empty. */
  result: string;
  /** Ids of the items the attempt gave, taken from the room data. */
  items: string[];
  /** True when the attempt found nothing. */
  empty: boolean;
  /** A short player-style remark, set when the attempt was empty. */
  remark: string | null;
}

export interface Visitor {
  /** True once the visitor has taken its last action. */
  readonly finished: boolean;
  /** Every attempt so far, in order. */
  readonly diary: DiaryEntry[];
  /** Takes one action and records it. Returns null once the visitor is finished. */
  step(): DiaryEntry | null;
}

/** The most actions a visit takes before it is finished. */
const ACTION_LIMIT = 12;

/** The order actions are tried in for each object: look first, then search, then take. */
const ACTION_ORDER: readonly VisitorAction[] = ['inspect', 'search', 'loot', 'lookUnder', 'open'];

/** The short player-style remark for an attempt that found nothing. */
const EMPTY_REMARKS: Partial<Record<VisitorAction, string>> = {
  search: 'Nothing hidden in there, I guess.',
  loot: 'Nothing to take from here.',
  lookUnder: 'Nothing else under there.',
  open: 'It is already open.',
};

/** Whether the object already offers the action, according to the room data. */
function offers(object: RoomObject, action: VisitorAction): boolean {
  switch (action) {
    case 'inspect':
    case 'search':
      return true;
    case 'loot':
      return object.loot.length > 0;
    case 'lookUnder':
      return object.lookUnder !== undefined;
    case 'open':
      return object.open !== undefined;
  }
}

/** Every object and action the room offers, in room order. */
function offeredPairs(room: Room): Array<{ objectId: string; action: VisitorAction }> {
  const pairs: Array<{ objectId: string; action: VisitorAction }> = [];
  for (const object of room.objects) {
    for (const action of ACTION_ORDER) {
      if (offers(object, action)) pairs.push({ objectId: object.id, action });
    }
  }
  return pairs;
}

/**
 * Creates a rule-based visitor for a room, acting on the given visit game. Each step tries the
 * next object and action the room offers, in room order, so no pair is tried twice. Every
 * outcome comes from the room interaction functions. The visitor is finished when it has
 * taken 12 actions or has no pair left to try.
 */
export function createVisitor(room: Room, store: StateStore): Visitor {
  const pending = offeredPairs(room);
  const diary: DiaryEntry[] = [];
  let finished = false;

  function attempt(objectId: string, action: VisitorAction): Omit<DiaryEntry, 'objectId' | 'action'> {
    switch (action) {
      case 'inspect':
        return { result: inspect(room, store, objectId).text, items: [], empty: false, remark: null };
      case 'search': {
        const empty = isEmpty(room, store, objectId);
        return { result: search(room, store, objectId).text, items: [], empty, remark: null };
      }
      case 'loot': {
        const taken = loot(room, store, objectId);
        const empty = taken.items.length === 0;
        const result = empty
          ? 'There is nothing to take.'
          : `Took ${taken.items.map((i) => i.name).join(', ')}.`;
        return { result, items: taken.items.map((i) => i.id), empty, remark: null };
      }
      case 'lookUnder': {
        const under = lookUnder(room, store, objectId);
        return {
          result: under.text,
          items: under.items.map((i) => i.id),
          empty: under.items.length === 0,
          remark: null,
        };
      }
      case 'open': {
        const empty = store.state.opened.has(objectId);
        return { result: openWindow(room, store, objectId).text, items: [], empty, remark: null };
      }
    }
  }

  return {
    get finished() {
      return finished;
    },
    get diary() {
      return diary;
    },
    step() {
      if (finished) return null;
      const pair = pending.shift();
      if (!pair) {
        finished = true;
        return null;
      }
      const outcome = attempt(pair.objectId, pair.action);
      const entry: DiaryEntry = {
        objectId: pair.objectId,
        action: pair.action,
        ...outcome,
        remark: outcome.empty ? (EMPTY_REMARKS[pair.action] ?? null) : null,
      };
      diary.push(entry);
      if (diary.length >= ACTION_LIMIT || pending.length === 0) finished = true;
      return entry;
    },
  };
}
