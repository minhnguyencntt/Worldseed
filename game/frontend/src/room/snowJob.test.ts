import { describe, expect, it } from 'vitest';
import { createDefaultState, loadState, saveState, STORAGE_KEY, type GameState } from './gameState';
import { pickUpParcel } from './snowJob';

// Contract (snow job):
//  - GameState has a numeric `parcels` count, 0 on a fresh game. Saves carry it.
//  - pickUpParcel is pure: it takes the purse and parcel count and returns the new ones,
//    plus `finished`. Each pickup pays 1 coin and adds 1 parcel, up to a limit of 3.
//  - Once the count is at the limit, a pickup leaves the purse and count unchanged and
//    reports the job as finished.
//  - An old save without the parcels field loads with a count of 0.

function makeStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
  };
}

// A started game with purse 0 and no parcels picked up.
const startedGame = (): GameState => ({
  ...createDefaultState(),
  started: true,
  purse: 0,
  parcels: 0,
});

// An old version 2 save written before the parcels field existed.
const oldSave = () =>
  JSON.stringify({
    version: 2,
    started: true,
    world: 'boys-room',
    screen: 'room',
    position: { x: 160, y: 130 },
    facing: 'down',
    doorUnlocked: false,
    dialogueLine: '',
    looted: [],
    inventory: [],
    journal: [],
  });

describe('snow job pickup', () => {
  it('a first pickup pays 1 coin and counts 1 parcel', () => {
    const state = startedGame();
    const result = pickUpParcel(state);

    expect(result.purse).toBe(1);
    expect(result.parcels).toBe(1);
  });

  it('a pickup that reaches the limit of 3 counts 3 parcels and pays 3 coins in total', () => {
    let state = startedGame();
    for (let i = 0; i < 3; i++) {
      const result = pickUpParcel(state);
      state = { ...state, purse: result.purse, parcels: result.parcels };
    }

    expect(state.purse).toBe(3);
    expect(state.parcels).toBe(3);
  });

  it('a pickup at the limit leaves the purse and count unchanged and reports the job finished', () => {
    const state = { ...startedGame(), purse: 3, parcels: 3 };
    const result = pickUpParcel(state);

    expect(result.purse).toBe(3);
    expect(result.parcels).toBe(3);
    expect(result.finished).toBe(true);
  });

  it('a pickup below the limit does not report the job finished on the first pickup', () => {
    const result = pickUpParcel(startedGame());
    expect(result.finished).toBe(false);
  });

  it('does not change the state it is given', () => {
    const state = startedGame();
    pickUpParcel(state);

    expect(state.purse).toBe(0);
    expect(state.parcels).toBe(0);
  });
});

describe('saved parcel count', () => {
  it('a new game starts with a count of 0', () => {
    expect(createDefaultState().parcels).toBe(0);
  });

  it('a saved count of 2 loads as 2', () => {
    const storage = makeStorage();
    const state = { ...startedGame(), parcels: 2 };
    saveState(state, storage);

    expect(loadState(storage).parcels).toBe(2);
  });

  it('an old save without the parcels field loads with a count of 0', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, oldSave());

    expect(loadState(storage).parcels).toBe(0);
  });
});
