import { getActiveNode } from '@game/systems/dialogue';
import { runStep } from '@game/systems/runner';
import { useGameStore } from '../store/gameStore';
import { useSessionStore } from '../store/sessionStore';
import { useUiStore } from '../store/uiStore';
import { playChoiceSelect } from '../components/storySounds';
import { activeStory } from './activeStory';
import { scene } from './content';
import { notifySession } from './sessionAutosave';
import { play as sfxPlay } from './sfx';

export function chooseOption(index: number): void {
  // The picked choice is read from the node that was active before the choice was applied.
  const before = useGameStore.getState().state;
  const node = before === null ? undefined : getActiveNode(before, scene);
  const choice = node?.choices[index];
  // An unknown index is not a pick: it plays no sound.
  if (choice) playChoiceSelect(sfxPlay, useUiStore.getState().soundEnabled);
  useGameStore.getState().setState((prev) => runStep({ scene }, prev, { type: 'choose', index }).state);
  const after = useGameStore.getState().state;
  if (node && choice && after !== null) {
    const session = useSessionStore.getState();
    session.appendStory({ speaker: node.speaker, text: choice.text });
    session.setStory(activeStory(after, scene));
  }
  notifySession();
}
