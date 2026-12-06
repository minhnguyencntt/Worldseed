import type { GameState } from './gameState';
import { QUESTS, isQuestDone } from './quests';
import { SHOPS } from './shops';

/**
 * The village shell's hint line, in the boy's voice, picked from the saved state alone.
 * - All quests done: the way back is through the gate.
 * - Otherwise, coins in the purse: a shop to spend them at.
 * - Otherwise, an empty purse with a quest still open: the coin-earning task.
 * Pure: reads the state and never changes it.
 */
export function villageHint(state: GameState): string {
  const allDone = QUESTS.every((q) => isQuestDone(state, q.id));
  if (allDone) {
    return 'I have seen everything here. I should head back through the gate to home.';
  }
  if (state.purse > 0) {
    const shop = SHOPS[0];
    return `I have a few coins. Maybe I can buy something at the ${shop.name}.`;
  }
  return 'My purse is empty. I could finish one of my little jobs to earn some coins.';
}
