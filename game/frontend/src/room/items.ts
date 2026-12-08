import type { GameState } from './gameState';
import type { LootItem } from './types';

/** The place a seed is planted in the garden patch. */
export const SOIL_PATCH_PLACE = 'soil-patch';

/** The place a seed is planted in the flower pot. */
export const POT_PLACE = 'flower-pot';

/** The carrot's item id. The carrot builds the snowman at the winter garden snowman spot. */
export const CARROT_ID = 'carrot';

/**
 * One usable item: what it is, where it fits, what using it there does, and the boy's line
 * when it is used anywhere else.
 */
export interface ItemDefinition {
  id: string;
  name: string;
  /** Short description shown in the inventory. */
  description: string;
  /** Name of the icon art. */
  icon: string;
  /** Places where the item fits. */
  usableAt: readonly string[];
  /** Applies the item's saved effect to the state, at the place it is used. */
  effect: (state: GameState, place: string) => void;
  /** The boy's line when the item is used somewhere it does not fit. */
  notHereLine: string;
}

export const ITEM_DEFINITIONS: Readonly<Record<string, ItemDefinition>> = {
  seed: {
    id: 'seed',
    name: 'Seed',
    description: 'A seed for the soil patch.',
    icon: 'seed',
    usableAt: [SOIL_PATCH_PLACE, POT_PLACE],
    effect: (state, place) => {
      if (place === POT_PLACE) {
        state.pot = 'planted';
        state.journal.push('Planted a seed in the flower pot.');
      } else {
        state.patch = 'planted';
        state.journal.push('Planted a seed in the soil patch.');
      }
    },
    notHereLine: "It won't grow here.",
  },
};

/** The map the boy finds under his bed. Shown in the Backpack with the map icon. */
export const MAP_ITEM: LootItem = {
  id: 'map',
  name: 'Map',
  description: 'A folded map of the Known world, with a green mark far away.',
  icon: 'map',
};

/** The carrot the boy pulls from the watered soil patch. Added to the inventory once per harvest. */
export const CARROT_ITEM: LootItem = {
  id: 'carrot',
  name: 'Carrot',
  description: 'A carrot pulled from the soil patch.',
  icon: 'carrot',
};

/** The compass's item id. The ranger gives one compass once, for three carrots. */
export const COMPASS_ID = 'compass';

/** The compass the ranger gives the boy. Added to the inventory once, at the handover. */
export const COMPASS_ITEM: LootItem = {
  id: COMPASS_ID,
  name: 'Compass',
  description: 'A brass compass from the ranger.',
  icon: 'compass',
};

/** The seed bag's item id. It is not in ITEM_DEFINITIONS, so the Backpack shows it with no USE action. */
export const SEED_BAG_ID = 'seed-bag';

/** The seed bag the boy finds in the Green Forest. Taken once into the backpack. */
export const SEED_BAG_ITEM: LootItem = {
  id: SEED_BAG_ID,
  name: 'Seed bag',
  description: 'A small bag of seeds, found on the forest trail.',
  icon: 'seed-bag',
};

/** A fresh inventory entry for the item with the given id. */
export function createItem(id: string): LootItem {
  const def = ITEM_DEFINITIONS[id];
  if (!def) throw new Error(`Unknown item: ${id}`);
  return { id: def.id, name: def.name, description: def.description, icon: def.icon };
}

/**
 * Uses one copy of an item at a place. Where it fits, applies its effect and removes exactly
 * one copy. Anywhere else, or when the item is not held, changes nothing and returns the
 * boy's line.
 */
export function useItem(
  state: GameState,
  itemId: string,
  place: string,
): { used: boolean; line: string } {
  const def = ITEM_DEFINITIONS[itemId];
  if (!def) return { used: false, line: '' };
  const index = state.inventory.findIndex((i) => i.id === itemId);
  if (index < 0 || !def.usableAt.includes(place)) {
    return { used: false, line: def.notHereLine };
  }
  def.effect(state, place);
  state.inventory.splice(index, 1);
  return { used: true, line: '' };
}
