import { describe, expect, it } from 'vitest';
import {
  STORAGE_KEY,
  createDefaultState,
  createStateStore,
  loadState,
  type GameState,
  type StateStore,
  type StorageLike,
} from './gameState';
import { canPlantSoilPatch, harvest, plantSoilPatch, useCarrotAtSnowman, water } from './interactions';
import { CARROT_ID, MAP_ITEM, SEED_BAG_ID, SEED_BAG_ITEM } from './items';
import { QUESTS, SNOWMAN_STEP, payQuestRewards } from './quests';
import { winterRoom } from './rooms/winterRoom';

// Contract (the garden patch grows carrots again with the forest seed bag):
//  - canPlantSoilPatch(state) is the decision the garden touch path uses: true when the soil patch
//    is empty, the flower pot is not planted, and the boy holds a seed or the forest seed bag.
//  - plantSoilPatch(target) plants the empty soil patch when canPlantSoilPatch(state) is true. A
//    held seed is used up first; with only the seed bag the patch is planted and the bag stays in
//    the backpack. It returns true when it planted, and otherwise changes nothing and returns false.
//  - A planted patch gives a carrot only after it is watered in that planting. Harvesting it adds
//    exactly one carrot to the inventory and returns the patch to empty.
//  - Harvesting an empty patch, or watering one, changes nothing.
//  - Every Journey step (QUESTS and SNOWMAN_STEP) stays done once done, and a quest reward is paid
//    once: payQuestRewards pays nothing more after the cycles.
//  - A version 2 save from before this change still loads as the same game, with no field needed.

const CARROT_COUNT_TARGET = 3;
const JOURNEY_STEPS = [...QUESTS, SNOWMAN_STEP];
/** Coins of the three quests in the old save: water-seed 2, map-from-bed 3, ask-road 3. */
const PAID_QUEST_COINS = 8;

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

const carrots = (s: GameState) => s.inventory.filter((i) => i.id === CARROT_ID).length;
const seedBags = (s: GameState) => s.inventory.filter((i) => i.id === SEED_BAG_ID).length;
const seeds = (s: GameState) => s.inventory.filter((i) => i.id === 'seed').length;
const allJourneyStepsDone = (s: GameState) => JOURNEY_STEPS.every((step) => step.isDone(s));

/**
 * A version 2 save from before this change: the boy is in the winter garden with the forest seed
 * bag, one carrot already used on the snowman, and every Journey step done and paid. It has none
 * of the fields this change may add.
 */
const OLD_SAVE_SNOWMAN_BUILT = JSON.stringify({
  version: 2,
  started: true,
  world: winterRoom.id,
  screen: 'garden',
  position: { x: 160, y: 130 },
  facing: 'down',
  doorUnlocked: true,
  dialogueLine: '',
  looted: ['backpack'],
  lookedUnder: ['bed'],
  opened: [],
  inventory: [{ ...MAP_ITEM }, { ...SEED_BAG_ITEM }],
  purse: PAID_QUEST_COINS,
  parcels: 0,
  journal: [
    'Woke up in my room.',
    'Found a seed bag on the forest trail.',
    'Planted a seed in the soil patch.',
    'I watered the sprout.',
    'I pulled a carrot from the soil patch.',
    'Snowman built! Carrot nose!',
  ],
  patch: 'empty',
  pot: 'empty',
  backpackOpened: true,
  watered: true,
  harvested: true,
  snowmanBuilt: true,
  askedAboutRoad: true,
  weatherTurn: 2,
  mapMarkFollowed: false,
  questsPaid: ['water-seed', 'map-from-bed', 'ask-road'],
  villageFrom: 'home-garden',
});

/** Storage holding one raw save, for loadState. */
function storageWith(raw: string): StorageLike {
  const storage = makeStorage();
  storage.setItem(STORAGE_KEY, raw);
  return storage;
}

/** The store for the old save, as the game loads it. */
function storeFromOldSave() {
  const storage = storageWith(OLD_SAVE_SNOWMAN_BUILT);
  return { storage, store: createStateStore(storage) };
}

/** One full cycle by touch: plant with the seed bag, water the planting, harvest the carrot. */
function plantWaterHarvest(target: StateStore) {
  plantSoilPatch(target);
  water(target);
  harvest(target);
}

describe('the old save loads with its progress', () => {
  it('loads as the saved game, not a fresh one', () => {
    const loaded = loadState(storageWith(OLD_SAVE_SNOWMAN_BUILT));
    expect(loaded.started).toBe(true);
    expect(loaded.snowmanBuilt).toBe(true);
    expect(seedBags(loaded)).toBe(1);
    expect(carrots(loaded)).toBe(0);
  });

  it('keeps every Journey step done and the quest coins paid once', () => {
    const loaded = loadState(storageWith(OLD_SAVE_SNOWMAN_BUILT));
    expect(allJourneyStepsDone(loaded)).toBe(true);
    expect(loaded.purse).toBe(PAID_QUEST_COINS);
    expect(loaded.questsPaid.size).toBe(QUESTS.length);
  });
});

describe('the planting decision on the garden patch', () => {
  it('offers planting on the emptied patch when the boy holds only the seed bag', () => {
    const { store } = storeFromOldSave();
    expect(store.state.patch).toBe('empty');
    expect(canPlantSoilPatch(store.state)).toBe(true);
  });

  it('offers planting when the boy holds a seed', () => {
    const state = { ...createDefaultState(), started: true, inventory: [{ ...SEED_BAG_ITEM }] };
    state.inventory.push({ id: 'seed', name: 'Seed', description: 'A seed for the soil patch.', icon: 'seed' });
    expect(canPlantSoilPatch(state)).toBe(true);
  });

  it('does not offer planting on a planted patch', () => {
    const { store } = storeFromOldSave();
    store.update((s) => void (s.patch = 'planted'));
    expect(canPlantSoilPatch(store.state)).toBe(false);
  });

  it('does not offer planting with neither a seed nor the seed bag', () => {
    const { store } = storeFromOldSave();
    store.update((s) => void (s.inventory = []));
    expect(canPlantSoilPatch(store.state)).toBe(false);
  });

  it('does not offer the seed bag once the seed went into the flower pot', () => {
    const { store } = storeFromOldSave();
    store.update((s) => void (s.pot = 'planted'));
    expect(canPlantSoilPatch(store.state)).toBe(false);
  });
});

describe('planting the emptied patch with the seed bag', () => {
  it('plants the patch and the seed bag stays in the backpack', () => {
    const { store } = storeFromOldSave();
    expect(plantSoilPatch(store)).toBe(true);
    expect(store.state.patch).toBe('planted');
    expect(seedBags(store.state)).toBe(1);
  });

  it('adds one journal entry for the planting', () => {
    const { store } = storeFromOldSave();
    const before = store.state.journal.length;
    plantSoilPatch(store);
    expect(store.state.journal.length - before).toBe(1);
  });

  it('with a seed and the seed bag held, uses up the seed and keeps the bag', () => {
    const { store } = storeFromOldSave();
    store.update((s) => void s.inventory.push({ id: 'seed', name: 'Seed', description: 'A seed for the soil patch.', icon: 'seed' }));
    plantSoilPatch(store);
    expect(seeds(store.state)).toBe(0);
    expect(seedBags(store.state)).toBe(1);
  });

  it('on a planted patch changes nothing and returns false', () => {
    const { store } = storeFromOldSave();
    plantSoilPatch(store);
    const before = structuredClone(store.state);
    expect(plantSoilPatch(store)).toBe(false);
    expect(store.state).toEqual(before);
  });
});

describe('three plant, water and harvest cycles on the old save', () => {
  it(`the backpack holds ${CARROT_COUNT_TARGET} carrots after ${CARROT_COUNT_TARGET} cycles`, () => {
    const { store } = storeFromOldSave();
    for (let i = 0; i < CARROT_COUNT_TARGET; i++) plantWaterHarvest(store);
    expect(carrots(store.state)).toBe(CARROT_COUNT_TARGET);
  });

  it('each cycle adds one carrot and returns the patch to empty', () => {
    const { store } = storeFromOldSave();
    for (let i = 1; i <= CARROT_COUNT_TARGET; i++) {
      plantWaterHarvest(store);
      expect(store.state.patch, `after cycle ${i}`).toBe('empty');
      expect(carrots(store.state), `after cycle ${i}`).toBe(i);
    }
  });

  it('the seed bag is not used up in any cycle', () => {
    const { store } = storeFromOldSave();
    for (let i = 0; i < CARROT_COUNT_TARGET; i++) {
      plantWaterHarvest(store);
      expect(seedBags(store.state), `after cycle ${i + 1}`).toBe(1);
    }
  });

  it('the snowman stays built and the new carrots are not used on it', () => {
    const { store } = storeFromOldSave();
    for (let i = 0; i < CARROT_COUNT_TARGET; i++) plantWaterHarvest(store);
    expect(store.state.snowmanBuilt).toBe(true);
    const { text } = useCarrotAtSnowman(store);
    expect(text).toMatch(/already built/i);
    expect(carrots(store.state)).toBe(CARROT_COUNT_TARGET);
  });

  it('completed Journey steps stay done', () => {
    const { store } = storeFromOldSave();
    for (let i = 0; i < CARROT_COUNT_TARGET; i++) {
      plantWaterHarvest(store);
      expect(allJourneyStepsDone(store.state), `after cycle ${i + 1}`).toBe(true);
    }
  });

  it('no quest reward is paid twice', () => {
    const { store } = storeFromOldSave();
    for (let i = 0; i < CARROT_COUNT_TARGET; i++) plantWaterHarvest(store);
    expect(store.state.purse).toBe(PAID_QUEST_COINS);
    expect(payQuestRewards(store.state)).toBe(false);
    expect(store.state.purse).toBe(PAID_QUEST_COINS);
  });

  it('the three carrots and the snowman are still there after a reload', () => {
    const { storage, store } = storeFromOldSave();
    for (let i = 0; i < CARROT_COUNT_TARGET; i++) plantWaterHarvest(store);
    const reloaded = createStateStore(storage).state;
    expect(carrots(reloaded)).toBe(CARROT_COUNT_TARGET);
    expect(reloaded.snowmanBuilt).toBe(true);
    expect(reloaded.patch).toBe('empty');
    expect(seedBags(reloaded)).toBe(1);
    expect(reloaded.purse).toBe(PAID_QUEST_COINS);
    expect(allJourneyStepsDone(reloaded)).toBe(true);
  });

  it('the saved game is still version 2', () => {
    const { storage, store } = storeFromOldSave();
    for (let i = 0; i < CARROT_COUNT_TARGET; i++) plantWaterHarvest(store);
    const saved = JSON.parse(storage.getItem(STORAGE_KEY)!);
    expect(saved.version).toBe(2);
  });
});

describe('the replanted patch must be watered again before it gives a carrot', () => {
  it('harvesting a replanted patch that was not watered gives no carrot and keeps it planted', () => {
    const { store } = storeFromOldSave();
    plantWaterHarvest(store);
    plantSoilPatch(store);
    harvest(store);
    expect(carrots(store.state)).toBe(1);
    expect(store.state.patch).toBe('planted');
  });

  it('watering the replanted patch then harvesting gives one more carrot', () => {
    const { store } = storeFromOldSave();
    plantWaterHarvest(store);
    plantSoilPatch(store);
    water(store);
    harvest(store);
    expect(carrots(store.state)).toBe(2);
    expect(store.state.patch).toBe('empty');
  });

  it('harvesting an emptied patch gives no carrot, says a line and changes nothing', () => {
    const { store } = storeFromOldSave();
    plantWaterHarvest(store);
    const before = structuredClone(store.state);
    const { text } = harvest(store);
    expect(text.trim().length).toBeGreaterThan(0);
    expect(store.state).toEqual(before);
  });

  it('watering an emptied patch changes nothing', () => {
    const { store } = storeFromOldSave();
    plantWaterHarvest(store);
    const before = structuredClone(store.state);
    water(store);
    expect(store.state).toEqual(before);
  });
});
