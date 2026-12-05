import type { GameState } from './gameState';

/**
 * The saved quest chain. Each step is derived from the game state alone, so it stays true
 * after later actions and survives a save and reload. Each step pays its coins once.
 */
export interface Quest {
  id: string;
  /** Coins the purse gains when the step is first seen as done. */
  reward: number;
  /** Whether the step is done, from the saved game state. */
  isDone: (state: GameState) => boolean;
}

export const QUESTS: readonly Quest[] = [
  {
    id: 'water-seed',
    reward: 2,
    isDone: (s) => s.watered,
  },
  {
    id: 'map-from-bed',
    reward: 3,
    isDone: (s) => s.lookedUnder.has('bed'),
  },
  {
    id: 'ask-road',
    reward: 3,
    isDone: (s) => s.askedAboutRoad,
  },
];

/** Whether the quest with this id is done in the given state. Unknown ids are never done. */
export function isQuestDone(state: GameState, id: string): boolean {
  const quest = QUESTS.find((q) => q.id === id);
  return quest ? quest.isDone(state) : false;
}

/**
 * The one reward rule. For each quest that is done and not yet paid, adds its reward to the purse
 * and records it as paid, in the same step. Running it again pays nothing more.
 * Returns whether any reward was paid.
 */
export function payQuestRewards(state: GameState): boolean {
  let paidAny = false;
  for (const quest of QUESTS) {
    if (state.questsPaid.has(quest.id) || !quest.isDone(state)) continue;
    state.purse += quest.reward;
    state.questsPaid.add(quest.id);
    paidAny = true;
  }
  return paidAny;
}
