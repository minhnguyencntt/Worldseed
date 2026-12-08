import type { GameState } from './gameState';

/**
 * A step in the Journey log. Each step is derived from the game state alone, so it stays true
 * after later actions and survives a save and reload.
 */
export interface Step {
  id: string;
  /** Whether the step is done, from the saved game state. */
  isDone: (state: GameState) => boolean;
}

/**
 * The saved quest chain. Each step pays its coins once.
 */
export interface Quest extends Step {
  /** Coins the purse gains when the step is first seen as done. */
  reward: number;
}

/**
 * The build-a-snowman step. It is listed after the quests in the Journey log and is done once the
 * snowman is built. It is not a quest: it pays no coins and is not part of the coin chain.
 */
export const SNOWMAN_STEP: Step = {
  id: 'build-snowman',
  isDone: (s) => s.snowmanBuilt,
};

/**
 * The 'Find the green mark' step, given by the ranger handover. It pays no coins and has no
 * completion condition yet, so it is never done. A later ticket defines how it is completed.
 */
export const GREEN_MARK_STEP: Step = {
  id: 'find-green-mark',
  isDone: () => false,
};

export const QUESTS: readonly Quest[] = [
  {
    id: 'water-seed',
    reward: 2,
    // `watered` is reset by each new planting, so the step also stays done once its reward is paid.
    isDone: (s) => s.watered || s.questsPaid.has('water-seed'),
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
