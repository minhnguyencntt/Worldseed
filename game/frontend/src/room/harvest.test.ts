import { describe, expect, it } from 'vitest';
import { createDefaultState, createStateStore, type GameState, type StorageLike } from './gameState';
import { HARVEST_LINE, HARVEST_REPEAT_LINE, harvest, water } from './interactions';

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

// Contract (the garden harvest hook, wired in main.ts):
//  - When the garden scene fires the harvest hook on a planted, watered patch, the hook harvests
//    the patch through the store: one carrot is added, harvested is saved to storage, and the
//    boy's line (HARVEST_LINE) is shown.
//  - Firing the hook again shows the repeat line and saves no second carrot.

/** The hook as main.ts wires it: harvests through the store and shows the line the rule returns. */
const makeHarvestHook = (store: ReturnType<typeof createStateStore>) => {
  const shown: string[] = [];
  const onHarvest = () => {
    let line = '';
    store.update((s) => {
      line = harvest(s).text;
    });
    shown.push(line);
  };
  return { onHarvest, shown };
};

describe('the garden harvest hook', () => {
  it('adds one carrot to the inventory when it fires on a planted, watered patch', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    store.update((s) => {
      Object.assign(s, plantedState({ watered: true }));
    });
    const { onHarvest } = makeHarvestHook(store);
    onHarvest();
    expect(carrotCount(store.state)).toBe(1);
  });

  it('saves harvested, so a fresh load of the game still shows it harvested with one carrot', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    store.update((s) => {
      Object.assign(s, plantedState({ watered: true }));
    });
    const { onHarvest } = makeHarvestHook(store);
    onHarvest();
    const reloaded = createStateStore(storage);
    expect(reloaded.state.harvested).toBe(true);
    expect(carrotCount(reloaded.state)).toBe(1);
  });

  it("shows the boy's harvest line", () => {
    const store = createStateStore(makeStorage());
    store.update((s) => {
      Object.assign(s, plantedState({ watered: true }));
    });
    const { onHarvest, shown } = makeHarvestHook(store);
    onHarvest();
    expect(shown).toEqual([HARVEST_LINE]);
  });

  it('firing again after the harvest adds no second carrot and shows the repeat line', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    store.update((s) => {
      Object.assign(s, plantedState({ watered: true }));
    });
    const { onHarvest, shown } = makeHarvestHook(store);
    onHarvest();
    onHarvest();
    expect(carrotCount(store.state)).toBe(1);
    expect(carrotCount(createStateStore(storage).state)).toBe(1);
    expect(shown).toEqual([HARVEST_LINE, HARVEST_REPEAT_LINE]);
  });
});
