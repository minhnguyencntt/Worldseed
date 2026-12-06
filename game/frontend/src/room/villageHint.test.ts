import { describe, expect, it } from 'vitest';
import { createDefaultState, type GameState } from './gameState';
import { QUESTS, isQuestDone } from './quests';
import { SHOPS } from './shops';
import { villageHint } from './villageHint';

// Contract (villageHint.ts):
//  - villageHint(state) returns one short line of text, in the boy's voice, picked from the saved
//    state alone. It does not change the state.
//  - All quests done: the line points back through the gate.
//  - Otherwise, purse with coins: the line names one of the village shops (SHOPS).
//  - Otherwise, empty purse (an unfinished coin quest is still open): the line names the coin-earning
//    task, which is about earning coins and does not name a shop or the gate.
//  - No line, in any case, contains 'no ideas'.

/** A fresh game in which the chain's steps are all still open. */
const fresh = (): GameState => createDefaultState();

/** Does every step of the quest chain: water the seed, take the map from under the bed, ask the neighbour. */
function finishAllQuests(state: GameState): GameState {
  state.watered = true;
  state.lookedUnder.add('bed');
  state.askedAboutRoad = true;
  return state;
}

const withPurse = (state: GameState, purse: number): GameState => ({ ...state, purse });

const shopNames = SHOPS.map((shop) => shop.name);
const namesAShop = (line: string) => shopNames.some((name) => line.includes(name));
const pointsToGate = (line: string) => /gate/i.test(line);
const aboutCoins = (line: string) => /coin/i.test(line);

describe('villageHint', () => {
  it('starts from a state where some quest is still open', () => {
    expect(QUESTS.some((q) => !isQuestDone(fresh(), q.id))).toBe(true);
  });

  it('names a shop when the purse has coins and goals are still open', () => {
    const state = withPurse(fresh(), 5);
    const line = villageHint(state);
    expect(namesAShop(line)).toBe(true);
    expect(pointsToGate(line)).toBe(false);
  });

  it('names a shop for any positive purse, even one coin', () => {
    const line = villageHint(withPurse(fresh(), 1));
    expect(namesAShop(line)).toBe(true);
  });

  it('names the coin-earning task when the purse is empty and a coin quest is open', () => {
    const line = villageHint(withPurse(fresh(), 0));
    expect(aboutCoins(line)).toBe(true);
    expect(namesAShop(line)).toBe(false);
    expect(pointsToGate(line)).toBe(false);
  });

  it('names the coin-earning task when the purse is empty and only some quests are done', () => {
    const state = withPurse(fresh(), 0);
    state.watered = true;
    const line = villageHint(state);
    expect(aboutCoins(line)).toBe(true);
    expect(namesAShop(line)).toBe(false);
  });

  it('points back through the gate when all goals are done', () => {
    const line = villageHint(finishAllQuests(withPurse(fresh(), 0)));
    expect(pointsToGate(line)).toBe(true);
    expect(namesAShop(line)).toBe(false);
  });

  it('still points back through the gate when all goals are done and the purse has coins', () => {
    const line = villageHint(finishAllQuests(withPurse(fresh(), 9)));
    expect(pointsToGate(line)).toBe(true);
  });

  it('never contains "no ideas" in any case', () => {
    const states = [
      withPurse(fresh(), 0),
      withPurse(fresh(), 4),
      finishAllQuests(withPurse(fresh(), 0)),
      finishAllQuests(withPurse(fresh(), 4)),
    ];
    for (const state of states) {
      expect(villageHint(state).toLowerCase()).not.toContain('no ideas');
    }
  });

  it('returns a short, non-empty line in every case', () => {
    const states = [withPurse(fresh(), 0), withPurse(fresh(), 4), finishAllQuests(withPurse(fresh(), 4))];
    for (const state of states) {
      const line = villageHint(state);
      expect(line.trim().length).toBeGreaterThan(0);
      expect(line.length).toBeLessThanOrEqual(120);
    }
  });

  it('does not change the state it reads', () => {
    const state = withPurse(fresh(), 3);
    const before = JSON.stringify({ ...state, lookedUnder: [...state.lookedUnder], questsPaid: [...state.questsPaid], opened: [...state.opened] });
    villageHint(state);
    const after = JSON.stringify({ ...state, lookedUnder: [...state.lookedUnder], questsPaid: [...state.questsPaid], opened: [...state.opened] });
    expect(after).toBe(before);
  });
});
