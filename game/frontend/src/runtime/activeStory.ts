import { getActiveNode } from '@game/systems/dialogue';
import type { GameState, SceneDef } from '@game/state/types';
import type { SessionFields } from '../store/sessionStore';

/**
 * The story panel line for the core state: the active dialogue node's speaker, text and choice texts.
 * Empty (speaker '', line '', no choices) when no dialogue line is active.
 */
export function activeStory(state: GameState, scene: SceneDef): SessionFields['story'] {
  const node = getActiveNode(state, scene);
  if (!node) {
    return { speaker: '', line: '', choices: [] };
  }
  return { speaker: node.speaker, line: node.text, choices: node.choices.map((c) => c.text) };
}
