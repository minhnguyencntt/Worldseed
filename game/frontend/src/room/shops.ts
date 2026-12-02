import type { GameState } from './gameState';
import type { LootItem } from './types';

/** A good for sale: the item it gives and what it costs in coins. */
export interface ShopGood extends LootItem {
  /** Whole, positive number of coins taken from the purse. */
  price: number;
}

export const SHOP_GOODS: ShopGood[] = [
  {
    id: 'lantern',
    name: 'Lantern',
    description: 'A tin lantern with a small glass pane, good for the dark roads.',
    icon: 'lantern',
    price: 5,
  },
  {
    id: 'wool-scarf',
    name: 'Wool Scarf',
    description: 'A thick red scarf knitted for the winter cold.',
    icon: 'wool-scarf',
    price: 8,
  },
];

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
