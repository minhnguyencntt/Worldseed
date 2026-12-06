import { describe, expect, it } from 'vitest';
import { createVisitGame } from './visitSession';
import { boysRoom } from './rooms/boysRoom';
import { createVisitor, type DiaryEntry, type VisitorAction } from './visitor';
import type { Room, RoomObject } from './types';

// API under test (game/frontend/src/room/visitor.ts):
//   createVisitor(room: Room, store: StateStore) -> Visitor
//   visitor.step() -> DiaryEntry          one attempt; records it in visitor.diary
//   visitor.finished: boolean              true once the visitor reports it is done
//   visitor.diary: DiaryEntry[]            every attempt so far, in order
//   DiaryEntry = {
//     objectId: string;                    an id of a room object
//     action: 'inspect' | 'search' | 'loot' | 'lookUnder' | 'open';
//     result: string;                      what the attempt gave, never empty
//     items: string[];                     ids of the items the attempt gave, if any
//     empty: boolean;                      true when the attempt found nothing
//     remark: string | null;               a short player-style remark, set when empty
//   }
// The visitor takes objects, actions and items only from the room data and gets each
// outcome from the existing room interaction functions.

/** The longest remark the visitor may write, in characters. */
const MAX_REMARK_LENGTH = 80;
/** The most actions a visit may take before it is finished. */
const ACTION_LIMIT = 12;
/** A guard so a broken visitor cannot loop forever in the test. */
const STEP_GUARD = 100;

/** The actions an object already offers, taken from its room data. */
function offeredActions(object: RoomObject): VisitorAction[] {
  const actions: VisitorAction[] = ['inspect', 'search'];
  if (object.loot.length > 0) actions.push('loot');
  if (object.lookUnder) actions.push('lookUnder');
  if (object.open) actions.push('open');
  return actions;
}

/** Every item id that the room data holds: loot items and LOOK UNDER items. */
function itemIdsInRoomData(room: Room): Set<string> {
  const ids = new Set<string>();
  for (const object of room.objects) {
    for (const item of object.loot) ids.add(item.id);
    if (object.lookUnder) ids.add(object.lookUnder.item.id);
  }
  return ids;
}

/** Runs a fresh visit game with a fresh visitor until it reports it is finished. */
function runFreshVisit(room: Room = boysRoom): { finished: boolean; diary: DiaryEntry[] } {
  const visit = createVisitGame();
  const visitor = createVisitor(room, visit);
  let guard = 0;
  while (!visitor.finished && guard < STEP_GUARD) {
    visitor.step();
    guard += 1;
  }
  return { finished: visitor.finished, diary: visitor.diary };
}

describe('the rule-based visitor on a fresh visit game', () => {
  const run = runFreshVisit();

  it('reports it is finished', () => {
    expect(run.finished).toBe(true);
  });

  it('takes at most 12 actions', () => {
    expect(run.diary.length).toBeGreaterThan(0);
    expect(run.diary.length).toBeLessThanOrEqual(ACTION_LIMIT);
  });

  it('names an existing room object and an action that object already offers on every step', () => {
    for (const entry of run.diary) {
      const object = boysRoom.objects.find((o) => o.id === entry.objectId);
      expect(object, `object ${entry.objectId} exists`).toBeDefined();
      expect(offeredActions(object!)).toContain(entry.action);
    }
  });

  it('records a diary entry with a result on every step', () => {
    for (const entry of run.diary) {
      expect(typeof entry.result).toBe('string');
      expect(entry.result.trim().length).toBeGreaterThan(0);
    }
  });

  it('gives a short remark on every empty result', () => {
    for (const entry of run.diary.filter((e) => e.empty)) {
      expect(typeof entry.remark).toBe('string');
      expect(entry.remark!.trim().length).toBeGreaterThan(0);
      expect(entry.remark!.length).toBeLessThanOrEqual(MAX_REMARK_LENGTH);
    }
  });

  it('follows every empty result with a different action or object', () => {
    run.diary.forEach((entry, index) => {
      if (!entry.empty) return;
      const next = run.diary[index + 1];
      expect(next, `a step follows the empty step ${index + 1}`).toBeDefined();
      const sameChoice = next.objectId === entry.objectId && next.action === entry.action;
      expect(sameChoice, `step ${index + 2} differs from empty step ${index + 1}`).toBe(false);
    });
  });

  it('uses no object or item outside the game data', () => {
    const objectIds = new Set(boysRoom.objects.map((o) => o.id));
    const itemIds = itemIdsInRoomData(boysRoom);
    for (const entry of run.diary) {
      expect(objectIds.has(entry.objectId)).toBe(true);
      for (const itemId of entry.items) {
        expect(itemIds.has(itemId), `item ${itemId} is in the room data`).toBe(true);
      }
    }
  });

  it('gives the same diary on two fresh runs', () => {
    const second = runFreshVisit();
    expect(second.finished).toBe(true);
    expect(second.diary).toEqual(run.diary);
  });
});
