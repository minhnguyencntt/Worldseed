import type { GameState, StateStore, VillageEntry, WorldId } from './gameState';
import type { LootItem, Room, RoomObject } from './types';
import { payQuestRewards } from './quests';
import {
  CARROT_ID,
  CARROT_ITEM,
  COMPASS_ITEM,
  SEED_BAG_ID,
  SEED_BAG_ITEM,
  SOIL_PATCH_PLACE,
  useItem,
} from './items';
import { boysRoom } from './rooms/boysRoom';
import { winterRoom } from './rooms/winterRoom';

export interface TextResult {
  text: string;
}

export interface LootResult {
  items: LootItem[];
  empty: boolean;
}

/** Interactions change the game through the store when given one (saved on every change). */
type StateTarget = StateStore | GameState;

const isStore = (t: StateTarget): t is StateStore => typeof (t as StateStore).update === 'function';

const readState = (t: StateTarget): GameState => (isStore(t) ? t.state : t);

/** Applies an action's change, then pays any quest step it completed (once; see quests.ts). */
function change(t: StateTarget, apply: (s: GameState) => void): void {
  const withRewards = (s: GameState) => {
    apply(s);
    payQuestRewards(s);
  };
  if (isStore(t)) t.update(withRewards);
  else withRewards(t);
}

function getObject(room: Room, objectId: string): RoomObject {
  const object = room.objects.find((o) => o.id === objectId);
  if (!object) throw new Error(`Unknown object: ${objectId}`);
  return object;
}

const searchEntry = (o: RoomObject) => `Searched ${o.name}`;

const GENERAL_EMPTY = 'There is nothing left here.';
const GENERAL_NOTHING_UNDER = 'There is nothing to look under here.';

/** An object has nothing left when it has no loot or was already looted. */
export function isEmpty(room: Room, state: StateTarget, objectId: string): boolean {
  const object = getObject(room, objectId);
  return object.loot.length === 0 || readState(state).looted.has(object.id);
}

/** Describes the object, or its empty line once its loot is taken. */
export function inspect(room: Room, state: StateTarget, objectId: string): TextResult {
  const object = getObject(room, objectId);
  const looted = readState(state).looted.has(object.id);
  change(state, (s) => {
    s.journal.push(`Inspected ${object.name}`);
  });
  if (looted) return { text: object.inspectEmpty ?? GENERAL_EMPTY };
  return { text: object.inspect };
}

/**
 * The line the boy says when a tap ends at an object: a line about that object (its description,
 * or its empty line once looted). It only reads the state: nothing is journaled, looted or saved.
 */
export function arrivalLine(room: Room, state: StateTarget, objectId: string): string {
  const object = getObject(room, objectId);
  if (readState(state).looted.has(object.id)) return object.inspectEmpty ?? GENERAL_EMPTY;
  return object.inspect;
}

/**
 * Puts the object's loot into the state and marks it looted. Coins go to the purse, items to the
 * inventory. Journals the loot once. Applied inside a change, so it is saved with it.
 */
function takeLoot(s: GameState, object: RoomObject, items: LootItem[]): void {
  for (const i of items) {
    if (i.coins !== undefined) s.purse += i.coins;
    else s.inventory.push({ ...i });
  }
  s.looted.add(object.id);
  s.journal.push(`Looted ${object.name}: ${items.map((i) => i.name).join(', ')}`);
}

/**
 * Describes what the object holds, or its empty line once its loot is taken. On an object with
 * lootOnSearch, the first search also takes the loot.
 */
export function search(room: Room, state: StateTarget, objectId: string): TextResult {
  const object = getObject(room, objectId);
  const looted = readState(state).looted.has(object.id);
  change(state, (s) => {
    s.journal.push(searchEntry(object));
    if (object.lootOnSearch && !s.looted.has(object.id)) {
      takeLoot(s, object, object.loot.map((i) => ({ ...i })));
    }
  });
  if (looted) return { text: object.searchEmpty ?? GENERAL_EMPTY };
  return { text: object.search };
}

/**
 * Takes the object's loot once. It is taken only after the object has been searched, except on
 * an object with lootOnSearch, which gives it on LOOT too.
 */
export function loot(room: Room, state: StateTarget, objectId: string): LootResult {
  const object = getObject(room, objectId);
  if (isEmpty(room, state, objectId)) return { items: [], empty: true };
  if (!object.lootOnSearch && !readState(state).journal.includes(searchEntry(object))) {
    return { items: [], empty: false };
  }

  const items = object.loot.map((i) => ({ ...i }));
  change(state, (s) => takeLoot(s, object, items));
  return { items, empty: true };
}

export interface LookUnderResult extends TextResult {
  items: LootItem[];
}

/**
 * LOOK UNDER: the boy says his line, and the object's item goes into the backpack once. It is
 * tracked apart from the loot, so the coins and the item can each be taken first. An object
 * without LOOK UNDER changes nothing.
 */
export function lookUnder(room: Room, state: StateTarget, objectId: string): LookUnderResult {
  const object = getObject(room, objectId);
  const under = object.lookUnder;
  if (!under) return { text: GENERAL_NOTHING_UNDER, items: [] };
  if (readState(state).lookedUnder.has(object.id)) return { text: under.emptyLine, items: [] };

  const item = { ...under.item };
  change(state, (s) => {
    s.inventory.push({ ...item });
    s.lookedUnder.add(object.id);
    s.journal.push(`Looked under ${object.name}: ${item.name}`);
  });
  return { text: under.line, items: [item] };
}

/** The boy's line the first time he waters the sprout. It is journaled once. */
// Short enough to show whole in the landscape phone's dialogue box (three lines of text).
export const WATERING_FIRST_LINE = 'I watered the sprout.';
/** The short line for every watering after the first. It changes nothing. */
export const WATERING_REPEAT_LINE = 'It has enough water.';
const GENERAL_NOTHING_TO_WATER = 'There is nothing to water here.';

/** Where the boy waters: the garden soil patch (default) or the indoor flower pot. */
export type WaterSpot = 'garden' | 'pot';

/**
 * WATERING: works only when a seed is planted in the chosen spot, the garden patch by default or
 * the flower pot with 'pot'. Either spot saves the same watered value, so either completes the
 * water-seed quest through the one payment path. The first watering of a planting saves the sprout
 * as watered, returns the boy's first line and journals it. Later waterings of that same planting
 * return the short repeat line and change neither the state nor the journal. Planting the patch
 * again clears watered, so the new planting is watered once more. With no seed planted in the
 * chosen spot, nothing changes.
 */
export function water(target: StateTarget, spot: WaterSpot = 'garden'): TextResult {
  const state = readState(target);
  const planted = spot === 'pot' ? state.pot === 'planted' : state.patch === 'planted';
  if (!planted) return { text: GENERAL_NOTHING_TO_WATER };
  if (state.watered) return { text: WATERING_REPEAT_LINE };

  change(target, (s) => {
    s.watered = true;
    s.journal.push(WATERING_FIRST_LINE);
  });
  return { text: WATERING_FIRST_LINE };
}

/** The boy's line when he pulls the carrot from the watered soil patch. */
export const HARVEST_LINE = 'I pulled a carrot from the soil patch.';
/** The line for every harvest after the first. It changes nothing. */
export const HARVEST_REPEAT_LINE = 'The soil patch has nothing more to give.';
const HARVEST_NOT_READY_LINE = 'The soil patch is not ready yet.';
const GENERAL_NOTHING_TO_HARVEST = 'There is nothing to harvest here.';

/**
 * HARVEST: works on the garden soil patch once a seed is planted and the patch is watered in that
 * planting. Each harvest adds one carrot to the inventory, returns the patch to empty (so it can be
 * planted again), saves harvested and journals the boy's line. An unwatered planting gives no carrot
 * and stays planted. On an emptied patch the harvest adds nothing and changes nothing.
 */
export function harvest(target: StateTarget): TextResult {
  const state = readState(target);
  if (state.patch !== 'planted') {
    return { text: state.harvested ? HARVEST_REPEAT_LINE : GENERAL_NOTHING_TO_HARVEST };
  }
  if (!state.watered) return { text: HARVEST_NOT_READY_LINE };

  change(target, (s) => {
    s.harvested = true;
    s.patch = 'empty';
    s.watered = false;
    s.inventory.push({ ...CARROT_ITEM });
    s.journal.push(HARVEST_LINE);
  });
  return { text: HARVEST_LINE };
}

/**
 * Whether the boy can plant the garden soil patch now: it is empty, the flower pot is not planted,
 * and he holds a seed or the forest seed bag.
 */
export function canPlantSoilPatch(state: GameState): boolean {
  if (state.patch !== 'empty' || state.pot === 'planted') return false;
  return state.inventory.some((i) => i.id === 'seed' || i.id === SEED_BAG_ID);
}

/**
 * PLANT the empty soil patch. A held seed is used up first. With only the forest seed bag, the
 * patch is planted and the bag stays in the backpack. Either way the planting starts unwatered.
 * Returns true when it planted; otherwise nothing changes and it returns false.
 */
export function plantSoilPatch(target: StateTarget): boolean {
  if (!canPlantSoilPatch(readState(target))) return false;
  change(target, (s) => {
    s.watered = false;
    if (s.inventory.some((i) => i.id === 'seed')) {
      useItem(s, 'seed', SOIL_PATCH_PLACE);
    } else {
      s.patch = 'planted';
      s.journal.push('Planted a seed in the soil patch.');
    }
  });
  return true;
}

/** The boy's line when the carrot builds the snowman at the snowman spot. */
export const SNOWMAN_BUILT_LINE = 'Snowman built! Carrot nose!';
/** The line for every use after the snowman is built. It changes nothing. */
export const SNOWMAN_REPEAT_LINE = 'The snowman is already built.';
/** The hint when the boy taps the snowman spot without a carrot. It changes nothing. */
export const SNOWMAN_HINT_LINE = 'The snowman needs a carrot for its nose.';

/**
 * SNOWMAN SPOT, with the carrot: the first use with a carrot in the inventory builds the snowman,
 * removes one carrot, saves the snowman as built, journals the boy's line and returns it. Once
 * built, later uses return the repeat line and use no carrot. With no carrot and no snowman, the
 * hint is returned and nothing changes.
 */
export function useCarrotAtSnowman(target: StateTarget): TextResult {
  const state = readState(target);
  if (state.snowmanBuilt) return { text: SNOWMAN_REPEAT_LINE };
  if (!state.inventory.some((i) => i.id === CARROT_ID)) return { text: SNOWMAN_HINT_LINE };

  change(target, (s) => {
    const index = s.inventory.findIndex((i) => i.id === CARROT_ID);
    s.inventory.splice(index, 1);
    s.snowmanBuilt = true;
    s.journal.push(SNOWMAN_BUILT_LINE);
  });
  return { text: SNOWMAN_BUILT_LINE };
}

/** How many carrots the ranger takes for the compass. */
export const RANGER_CARROT_PRICE = 3;
/** The journal line for the ranger handover. */
export const RANGER_HANDOVER_JOURNAL = 'Gave the ranger three carrots and got a compass.';
/** The ranger's reply on the handover talk. Short enough to read whole in the dialogue box. */
export const RANGER_HANDOVER_LINE =
  'Three carrots, thank you. Take this compass. Find the green mark on your map.';
/** The ranger's reply on every talk after the handover. It changes nothing. */
export const RANGER_REPEAT_LINE = 'The ranger nods. You already have the compass.';

/**
 * TALK TO THE RANGER: with fewer than three carrots, the reply says how many are still needed and
 * nothing changes. With three or more, the first talk removes exactly three carrots, adds one
 * compass and records the handover, all in one state change, and journals it. After the handover,
 * talking again takes and gives nothing.
 */
export function talkToRanger(target: StateTarget): TextResult {
  const state = readState(target);
  if (state.rangerHandedOver) return { text: RANGER_REPEAT_LINE };

  const carrots = state.inventory.filter((i) => i.id === CARROT_ID).length;
  if (carrots < RANGER_CARROT_PRICE) {
    const needed = RANGER_CARROT_PRICE - carrots;
    return {
      text: `The ranger says: bring ${needed} more ${needed === 1 ? 'carrot' : 'carrots'} before I can give you anything.`,
    };
  }

  change(target, (s) => {
    for (let n = 0; n < RANGER_CARROT_PRICE; n++) {
      const index = s.inventory.findIndex((i) => i.id === CARROT_ID);
      s.inventory.splice(index, 1);
    }
    s.inventory.push({ ...COMPASS_ITEM });
    s.rangerHandedOver = true;
    s.journal.push(RANGER_HANDOVER_JOURNAL);
  });
  return { text: RANGER_HANDOVER_LINE };
}

/** The neighbour's answer about the long road. Given on every ask. */
export const ROAD_ANSWER =
  'The long road runs past the far hills. I walked it once. Pack warm bread, and start early.';

/**
 * ASK ABOUT THE ROAD: the neighbour always gives the answer. The first ask saves the neighbour
 * as asked and journals the answer once; later asks return the answer and change nothing.
 */
export function askAboutRoad(target: StateTarget): TextResult {
  if (!readState(target).askedAboutRoad) {
    change(target, (s) => {
      s.askedAboutRoad = true;
      s.journal.push(ROAD_ANSWER);
    });
  }
  return { text: ROAD_ANSWER };
}

/** The boy's line when he inspects the fallen lantern on the forest trail. */
export const FALLEN_LANTERN_LINE = 'A lantern by the trail. I wonder who walked home this way.';

/** INSPECT the fallen lantern: the boy's line. It changes nothing. */
export function inspectFallenLantern(_target: StateTarget): TextResult {
  return { text: FALLEN_LANTERN_LINE };
}

/**
 * TAKE the seed bag in the Green Forest. The bag goes into the backpack once; taking it again, or
 * after a save and reload, changes nothing. The bag stays in the inventory (it has no USE action).
 */
export function takeSeedBag(target: StateTarget): TextResult {
  const held = readState(target).inventory.some((i) => i.id === SEED_BAG_ID);
  if (!held) {
    change(target, (s) => {
      s.inventory.push({ ...SEED_BAG_ITEM });
      s.journal.push('Found a seed bag on the forest trail.');
    });
  }
  return { text: '' };
}

/** The boy's line on a rainy home garden look. */
export const RAIN_LINE = 'It is raining on the garden. I will wait for the rain to pass.';
/** The seed planting hint, the same line the boy says on arriving with the seed. */
export const SEED_PLANT_HINT = 'I could plant this seed at the soil patch.';

export type OutsideWorld = 'garden' | 'winter';

export interface OutsideLookResult {
  /** 'rain' or 'sun' on a home garden look; null on a winter look. */
  weather: 'rain' | 'sun' | null;
  /** The boy's lines for the look. Only a rainy home garden look includes the rain line. */
  lines: string[];
  /** The seed planting hint when a seed is held and the soil patch is empty, else null. */
  hint: string | null;
}

/**
 * LOOK OUTSIDE. A home garden look alternates rain and sun, starting with rain, by the saved
 * `weatherTurn`, which then advances by one. A winter look changes nothing. The seed hint is
 * returned on every home garden look.
 */
export function lookOutside(target: StateTarget, world: OutsideWorld): OutsideLookResult {
  const state = readState(target);
  const hint =
    state.inventory.some((i) => i.id === 'seed') && state.patch === 'empty' ? SEED_PLANT_HINT : null;
  if (world === 'winter') return { weather: null, lines: [], hint: null };

  const rainy = state.weatherTurn % 2 === 0;
  change(target, (s) => {
    s.weatherTurn += 1;
  });
  return rainy
    ? { weather: 'rain', lines: [RAIN_LINE], hint }
    : { weather: 'sun', lines: [], hint };
}

/** The Journey Log note for following the green mark on the map. */
export const MAP_MARK_NOTE =
  'Followed the green mark on the map. It leads to the Old Seed Tree, at the end of the long road.';

/**
 * FOLLOW THE GREEN MARK: the first follow saves the mark as followed and journals the note once,
 * in the same state change. Later follows, including after a save and reload, change nothing.
 */
export function followMapMark(target: StateTarget): TextResult {
  if (!readState(target).mapMarkFollowed) {
    change(target, (s) => {
      s.mapMarkFollowed = true;
      s.journal.push(MAP_MARK_NOTE);
    });
  }
  return { text: MAP_MARK_NOTE };
}

/**
 * Going through a garden gate into the village: records the garden the boy came from and shows the
 * village screen. The village return gate uses the record (see returnFromVillage).
 */
export function enterVillage(target: StateTarget, from: VillageEntry): void {
  change(target, (s) => {
    s.villageFrom = from;
    s.screen = 'village';
  });
}

/** The Home Garden gate: it takes the boy into the village. It gives no line, so the text is empty. */
export function gardenGateTap(target: StateTarget): TextResult {
  enterVillage(target, 'home-garden');
  return { text: '' };
}

/**
 * The village return gate: the boy goes back to the garden he entered from, the Home Garden or the
 * winter garden. Saves without the record count as the winter garden.
 */
export function returnFromVillage(target: StateTarget): WorldId {
  const world: WorldId = readState(target).villageFrom === 'home-garden' ? boysRoom.id : winterRoom.id;
  change(target, (s) => {
    s.world = world;
    s.screen = 'garden';
  });
  return world;
}

const GENERAL_WONT_OPEN = 'That will not open.';

/**
 * OPEN: the boy's line every time. The first opening is journaled; later ones add nothing.
 * Loot, looted state and the inventory are never changed. An object without OPEN changes nothing.
 */
export function openWindow(room: Room, state: StateTarget, objectId: string): TextResult {
  const object = getObject(room, objectId);
  const opening = object.open;
  if (!opening) return { text: GENERAL_WONT_OPEN };
  if (!readState(state).opened.has(object.id)) {
    change(state, (s) => {
      s.opened.add(object.id);
      s.journal.push(opening.line);
    });
  }
  return { text: opening.line };
}
