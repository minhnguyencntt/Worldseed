import type { GameState } from './gameState';
import type { LootItem } from './types';

/** A good for sale: the item it gives and what it costs in coins. */
export interface ShopGood extends LootItem {
  /** Whole, positive number of coins taken from the purse. */
  price: number;
}

/** A village shop: a stall that sells its own goods. */
export interface Shop {
  id: string;
  name: string;
  goods: ShopGood[];
}

export const SHOPS: Shop[] = [
  {
    id: 'hot-cocoa',
    name: 'Hot Cocoa Stall',
    goods: [
      {
        id: 'hot-cocoa',
        name: 'Hot Cocoa',
        description: 'A steaming cup of cocoa with cinnamon, sweet enough to warm the hands.',
        icon: 'hot-cocoa',
        price: 3,
      },
      {
        id: 'gingerbread-cookie',
        name: 'Gingerbread Cookie',
        description: 'A spiced cookie shaped like a little star.',
        icon: 'gingerbread-cookie',
        price: 2,
      },
      {
        id: 'winter-hat',
        name: 'Winter Hat',
        description: 'A knitted hat with a fold-up brim, for long days in the snow.',
        icon: 'winter-hat',
        price: 7,
      },
    ],
  },
  {
    id: 'skates-and-sleds',
    name: 'Skates and Sleds',
    goods: [
      {
        id: 'lantern',
        name: 'Lantern',
        description: 'A tin lantern with a small glass pane, good for the dark roads.',
        icon: 'lantern',
        price: 5,
      },
      {
        id: 'ice-skates',
        name: 'Ice Skates',
        description: 'Steel blades strapped to sturdy boots, for the frozen pond.',
        icon: 'ice-skates',
        price: 6,
      },
      {
        id: 'toy-sled',
        name: 'Toy Sled',
        description: 'A small wooden sled with iron runners, built for the hill behind the village.',
        icon: 'toy-sled',
        price: 9,
      },
    ],
  },
  {
    id: 'souvenirs',
    name: 'Souvenir Shop',
    goods: [
      {
        id: 'little-medal',
        name: 'Little Medal',
        description: 'A brass medal on a red ribbon, given for a brave deed in the village.',
        icon: 'little-medal',
        price: 4,
      },
      {
        id: 'wool-scarf',
        name: 'Wool Scarf',
        description: 'A thick red scarf knitted for the winter cold.',
        icon: 'wool-scarf',
        price: 8,
      },
      {
        id: 'water-bottle',
        name: 'Water Bottle',
        description: 'A tin bottle with a cork stopper, filled at the village well.',
        icon: 'water-bottle',
        price: 3,
      },
      {
        id: 'warm-coat',
        name: 'Warm Coat',
        description: 'A thick wool coat with deep pockets, lined against the winter wind.',
        icon: 'warm-coat',
        price: 5,
      },
    ],
  },
];

/** Every good sold in any shop. */
export const SHOP_GOODS: ShopGood[] = SHOPS.flatMap((s) => s.goods);

export interface BuyResult {
  /** Whether the good was bought. A refused purchase changes nothing. */
  bought: boolean;
}

/**
 * Buys a good with coins from the purse. Unknown goods and a purse smaller than the price are
 * refused and leave the state unchanged. Otherwise the price is spent and the good goes into the
 * inventory.
 */
export function buy(state: GameState, goodId: string): BuyResult {
  const good = SHOP_GOODS.find((g) => g.id === goodId);
  if (!good) return { bought: false };
  if (state.purse < good.price) return { bought: false };

  state.purse -= good.price;
  state.inventory.push({
    id: good.id,
    name: good.name,
    description: good.description,
    icon: good.icon,
  });
  return { bought: true };
}
