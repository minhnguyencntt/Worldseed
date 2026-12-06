import { describe, expect, it } from 'vitest';
import { createDefaultState, createStateStore, type GameState, type StorageLike } from './gameState';
import { harvest, water } from './interactions';

// Contract (harvesting the soil patch):
//  - harvest(target) takes a StateStore or a GameState and returns { text }.
//  - Harvesting a watered, planted soil patch (patch === 'planted' and watered === true) adds one
//    carrot (inventory item id 'carrot') and sets state.harvested to true.
//  - Harvesting again gives no carrot: the inventory still holds exactly one carrot.
//  - Harvesting an unwatered patch gives no carrot: the inventory holds no carrot.

const CARROT_ID = 'carrot';

const carrotCount = (s: GameState) => s.inventory.filter((i) => i.id === CARROT_ID).length;

const makeStorage = (): StorageLike & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
};

/** A fresh game whose soil patch has a seed planted in it. */
const plantedState = (over: Partial<GameState> = {}): GameState => ({
  ...createDefaultState(),
  started: true,
  screen: 'garden',
  patch: 'planted',
  ...over,
});

describe('harvesting a watered soil patch', () => {
  it('gives the inventory one carrot', () => {
    const state = plantedState({ watered: true });
    harvest(state);
    expect(carrotCount(state)).toBe(1);
  });

  it('marks the patch as harvested', () => {
    const state = plantedState({ watered: true });
    harvest(state);
    expect(state.harvested).toBe(true);
  });

  it('returns a non-empty line for the boy', () => {
    const { text } = harvest(plantedState({ watered: true }));
    expect(text.trim().length).toBeGreaterThan(0);
  });

  it('a second harvest gives no carrot, so the inventory still holds one', () => {
    const state = plantedState({ watered: true });
    harvest(state);
    harvest(state);
    expect(carrotCount(state)).toBe(1);
  });

  it('a second harvest changes nothing in the inventory', () => {
    const state = plantedState({ watered: true });
    harvest(state);
    const afterFirst = structuredClone(state.inventory);
    harvest(state);
    expect(state.inventory).toEqual(afterFirst);
  });

  it('works through a store and the store keeps the single carrot', () => {
    const store = createStateStore(makeStorage());
    store.update((s) => {
      Object.assign(s, plantedState({ watered: true }));
    });
    harvest(store);
    harvest(store);
    expect(carrotCount(store.state)).toBe(1);
    expect(store.state.harvested).toBe(true);
  });

  it('after watering through the garden, harvesting gives one carrot', () => {
    const state = plantedState();
    water(state);
    harvest(state);
    expect(carrotCount(state)).toBe(1);
  });
});

describe('harvesting an unwatered soil patch', () => {
  it('gives no carrot', () => {
    const state = plantedState({ watered: false });
    harvest(state);
    expect(carrotCount(state)).toBe(0);
  });

  it('gives no carrot on repeated harvests', () => {
    const state = plantedState({ watered: false });
    harvest(state);
    harvest(state);
    expect(carrotCount(state)).toBe(0);
  });

  it('leaves the inventory empty', () => {
    const state = plantedState({ watered: false, inventory: [] });
    harvest(state);
    expect(state.inventory).toEqual([]);
  });
});
