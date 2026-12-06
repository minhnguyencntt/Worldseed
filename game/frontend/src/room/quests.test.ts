import { describe, expect, it } from 'vitest';
import { STORAGE_KEY, createStateStore, loadState, type GameState, type StorageLike } from './gameState';
import { askAboutRoad, lookUnder, water } from './interactions';
import { QUESTS, SNOWMAN_STEP, isQuestDone, payQuestRewards } from './quests';
import { boysRoom } from './rooms/boysRoom';

// Contract (the saved quest chain):
//  - QUESTS lists three steps in order: water the planted seed (2 coins), take the map from under
//    the bed into the backpack (3 coins), ask the neighbour about the long road (3 coins).
//  - SNOWMAN_STEP is the build-a-snowman step. It is listed after the quests in the Journey log, is
//    done once the snowman is built (snowmanBuilt), and pays no coins. It is not part of QUESTS, so
//    the coin chain and the village hint are unchanged by it.
//  - isQuestDone(state, id) is derived from the game state alone: the sprout is watered, the bed's
//    map has been taken, the neighbour has been asked.
//  - Each completed step adds its coins to the purse exactly once. The reward is paid on the action
//    that completes the step, or on load for a step the save completed but never paid for. A step
//    done out of order pays at once. Repeated actions and reloads add nothing.
//  - Version 2 saves from before the quest chain load; their completed steps are paid once, and
//    loading again adds nothing.
//  - START OVER leaves no quest done, nothing paid, and the snowman not built.

const BED = 'bed';

function makeStorage(): StorageLike & { data: Map<string, string> } {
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
}

/** Puts a seed in the soil patch, as planting does in the garden. */
function plantSeed(store: ReturnType<typeof createStateStore>): void {
  store.update((s) => {
    s.patch = 'planted';
  });
}

/** Does all three steps once each, in chain order. */
function completeAll(store: ReturnType<typeof createStateStore>): void {
  water(store);
  lookUnder(boysRoom, store, BED);
  askAboutRoad(store);
}

/** Builds the snowman at the winter garden snowman spot. */
function buildSnowman(store: ReturnType<typeof createStateStore>): void {
  store.update((s) => {
    s.snowmanBuilt = true;
  });
}

const allDone = (state: GameState) => QUESTS.every((q) => isQuestDone(state, q.id));
const noneDone = (state: GameState) => QUESTS.every((q) => !isQuestDone(state, q.id));

/**
 * A version 2 save from before the quest chain: the sprout is watered and the map is under the
 * bed's look, the neighbour is not asked yet. Nothing in it records a quest being paid.
 */
const OLD_SAVE_WATERED_AND_MAP = JSON.stringify({
  version: 2,
  started: true,
  world: 'boys-room',
  screen: 'garden',
  position: { x: 165, y: 105 },
  facing: 'down',
  doorUnlocked: true,
  dialogueLine: '',
  looted: [],
  lookedUnder: ['bed'],
  opened: [],
  inventory: [
    {
      id: 'map',
      name: 'Map',
      description: 'A folded map of the Known world, with a green mark far away.',
      icon: 'map',
    },
  ],
  purse: 1,
  journal: [
    'Woke up in my room.',
    'Stepped outside',
    'Planted a seed in the soil patch.',
    'I gave the sprout a drink of water.',
    'Looked under Bed: Map',
  ],
  patch: 'planted',
  pot: 'empty',
  backpackOpened: true,
  watered: true,
  askedAboutRoad: false,
});

describe('a new game: the three steps pay 2, 3 and 3', () => {
  it('pays 2, 3 and 3 as the seed is watered, the map is taken and the neighbour is asked', () => {
    const store = createStateStore(makeStorage());
    expect(store.state.purse).toBe(0);
    expect(noneDone(store.state)).toBe(true);

    plantSeed(store);
    water(store);
    expect(store.state.purse).toBe(2);
    expect(isQuestDone(store.state, QUESTS[0].id)).toBe(true);

    lookUnder(boysRoom, store, BED);
    expect(store.state.purse).toBe(5);
    expect(isQuestDone(store.state, QUESTS[1].id)).toBe(true);

    askAboutRoad(store);
    expect(store.state.purse).toBe(8);
    expect(isQuestDone(store.state, QUESTS[2].id)).toBe(true);
    expect(allDone(store.state)).toBe(true);
  });

  it('watering before the seed is planted is not a step and pays nothing', () => {
    const store = createStateStore(makeStorage());
    water(store);
    expect(store.state.purse).toBe(0);
    expect(isQuestDone(store.state, QUESTS[0].id)).toBe(false);

    plantSeed(store);
    water(store);
    expect(store.state.purse).toBe(2);
  });
});

describe('repeated actions', () => {
  it('pay nothing more when the same actions are repeated', () => {
    const store = createStateStore(makeStorage());
    plantSeed(store);
    completeAll(store);
    expect(store.state.purse).toBe(8);

    for (let i = 0; i < 3; i++) {
      water(store);
      lookUnder(boysRoom, store, BED);
      askAboutRoad(store);
    }
    expect(store.state.purse).toBe(8);
    expect(allDone(store.state)).toBe(true);
  });
});

describe('out-of-order completion', () => {
  it('a step done before the others pays at once, and each step still pays once', () => {
    const store = createStateStore(makeStorage());

    askAboutRoad(store);
    expect(store.state.purse).toBe(3);

    lookUnder(boysRoom, store, BED);
    expect(store.state.purse).toBe(6);

    plantSeed(store);
    water(store);
    expect(store.state.purse).toBe(8);

    water(store);
    lookUnder(boysRoom, store, BED);
    askAboutRoad(store);
    expect(store.state.purse).toBe(8);
    expect(allDone(store.state)).toBe(true);
  });
});

describe('save and reload', () => {
  it('a finished chain reloads with the same purse, and nothing more is paid on any later load', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    plantSeed(store);
    completeAll(store);

    const reloaded = createStateStore(storage);
    expect(reloaded.state.purse).toBe(8);
    expect(allDone(reloaded.state)).toBe(true);

    water(reloaded);
    lookUnder(boysRoom, reloaded, BED);
    askAboutRoad(reloaded);
    expect(createStateStore(storage).state.purse).toBe(8);
    expect(loadState(storage).purse).toBe(8);
    expect(loadState(storage).purse).toBe(8);
  });

  it('a part-finished chain reloads with the steps done and pays the rest once', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    plantSeed(store);
    water(store);
    expect(store.state.purse).toBe(2);

    const reloaded = createStateStore(storage);
    expect(reloaded.state.purse).toBe(2);
    lookUnder(boysRoom, reloaded, BED);
    expect(createStateStore(storage).state.purse).toBe(5);
    expect(createStateStore(storage).state.purse).toBe(5);
  });
});

describe('an older save with some steps already done', () => {
  it('loads successfully and keeps its progress', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WATERED_AND_MAP);
    const loaded = loadState(storage);

    expect(loaded.started).toBe(true);
    expect(loaded.screen).toBe('garden');
    expect(loaded.position).toEqual({ x: 165, y: 105 });
    expect(loaded.patch).toBe('planted');
    expect(loaded.watered).toBe(true);
    expect(loaded.lookedUnder.has('bed')).toBe(true);
    expect(loaded.inventory.map((i) => i.id)).toEqual(['map']);
    expect(loaded.journal).toHaveLength(5);
  });

  it('pays the steps it already has once, however many times it is loaded', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WATERED_AND_MAP);

    // The watered sprout (2) and the map (3) are paid on the first load: 1 + 2 + 3.
    expect(loadState(storage).purse).toBe(6);
    expect(loadState(storage).purse).toBe(6);
    expect(createStateStore(storage).state.purse).toBe(6);
    expect(createStateStore(storage).state.purse).toBe(6);
  });

  it('the steps left to do still pay once each, after the two loads', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WATERED_AND_MAP);
    loadState(storage);
    loadState(storage);

    const store = createStateStore(storage);
    expect(isQuestDone(store.state, QUESTS[2].id)).toBe(false);
    askAboutRoad(store);
    askAboutRoad(store);
    expect(createStateStore(storage).state.purse).toBe(9);
  });

  it('an older save with no steps done pays nothing on load', () => {
    const storage = makeStorage();
    storage.setItem(
      STORAGE_KEY,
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
        purse: 0,
        journal: [],
      }),
    );
    expect(loadState(storage).purse).toBe(0);
    expect(loadState(storage).purse).toBe(0);
    expect(noneDone(loadState(storage))).toBe(true);
  });
});

describe('reset (START OVER)', () => {
  it('leaves no quest done and an empty purse', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    plantSeed(store);
    completeAll(store);
    expect(allDone(store.state)).toBe(true);

    store.reset();
    expect(store.state.purse).toBe(0);
    expect(noneDone(store.state)).toBe(true);

    const fromSave = createStateStore(storage).state;
    expect(fromSave.purse).toBe(0);
    expect(noneDone(fromSave)).toBe(true);
  });

  it('after a reset the chain pays from zero again, once per step', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    plantSeed(store);
    completeAll(store);
    store.reset();

    plantSeed(store);
    completeAll(store);
    expect(store.state.purse).toBe(8);
    expect(createStateStore(storage).state.purse).toBe(8);
  });

  it('an old save with steps done pays them again after START OVER', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WATERED_AND_MAP);
    const store = createStateStore(storage);
    expect(store.state.purse).toBe(6);

    store.reset();
    expect(store.state.purse).toBe(0);
    expect(noneDone(store.state)).toBe(true);

    plantSeed(store);
    water(store);
    expect(store.state.purse).toBe(2);
  });

  it('takes the snowman down too, so the build-a-snowman step is not done after a reset', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    buildSnowman(store);
    expect(SNOWMAN_STEP.isDone(store.state)).toBe(true);

    store.reset();
    expect(SNOWMAN_STEP.isDone(store.state)).toBe(false);
    expect(SNOWMAN_STEP.isDone(createStateStore(storage).state)).toBe(false);
  });
});

describe('the build-a-snowman step', () => {
  it('is separate from the coin chain, which stays three steps paying 2, 3 and 3', () => {
    expect(QUESTS).toHaveLength(3);
    expect(QUESTS.map((q) => q.reward)).toEqual([2, 3, 3]);
    expect(QUESTS.map((q) => q.id)).not.toContain(SNOWMAN_STEP.id);
  });

  it('is not done on a new game', () => {
    const store = createStateStore(makeStorage());
    expect(SNOWMAN_STEP.isDone(store.state)).toBe(false);
  });

  it('is not done just because the three coin steps are done', () => {
    const store = createStateStore(makeStorage());
    plantSeed(store);
    completeAll(store);
    expect(allDone(store.state)).toBe(true);
    expect(SNOWMAN_STEP.isDone(store.state)).toBe(false);
  });

  it('is done once the snowman is built, and stays done after a reload', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    buildSnowman(store);
    expect(SNOWMAN_STEP.isDone(store.state)).toBe(true);
    expect(SNOWMAN_STEP.isDone(createStateStore(storage).state)).toBe(true);
  });

  it('pays no coins when the snowman is built, and building it again pays nothing', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    plantSeed(store);
    completeAll(store);
    expect(store.state.purse).toBe(8);

    buildSnowman(store);
    expect(store.state.purse).toBe(8);
    buildSnowman(store);
    expect(store.state.purse).toBe(8);
    expect(createStateStore(storage).state.purse).toBe(8);
  });

  it('is not done in an older save with no snowman record', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WATERED_AND_MAP);
    expect(SNOWMAN_STEP.isDone(loadState(storage))).toBe(false);
  });

  it('is not paid by the reward rule even when built', () => {
    const store = createStateStore(makeStorage());
    buildSnowman(store);
    payQuestRewards(store.state);
    expect(store.state.purse).toBe(0);
  });
});
