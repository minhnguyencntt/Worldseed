import { describe, expect, it } from 'vitest';
import { createInitialState } from '@game/state/gameState';
import { getActiveNode } from '@game/systems/dialogue';
import { runStep } from '@game/systems/runner';
import { scene, world } from '../src/runtime/content';

// chooseOption was removed from @game/systems/dialogue; dialogue choices go through runStep.
// Uses the real bundled bedroom.yaml and world.yaml (via the content runtime), not a hand-written fixture.
describe('opening dialogue', () => {
  it('shows the boy’s opening line with the two starting choices', () => {
    const state = createInitialState(world, scene);
    const node = getActiveNode(state, scene);

    expect(node?.text).toBe("I don't know what to do next. What should we do?");
    expect(node?.choices.map((choice) => choice.text)).toEqual(['Look around the room', "Let's explore"]);
  });

  it('moves to the look-around branch and sets looked_around when the first choice is picked', () => {
    const state = createInitialState(world, scene);
    const next = runStep({ scene }, state, { type: 'choose', index: 0 }).state;

    expect(next.activeDialogue).toBe('look-around');
    expect(next.flags.looked_around).toBe(true);
  });

  it('moves to the explore branch and sets exploring when the second choice is picked on a fresh state', () => {
    const state = createInitialState(world, scene);
    const next = runStep({ scene }, state, { type: 'choose', index: 1 }).state;

    expect(next.activeDialogue).toBe('explore');
    expect(next.flags.exploring).toBe(true);
  });

  it('ends the dialogue when the follow-up node’s only choice is picked', () => {
    const afterFirstChoice = runStep(
      { scene },
      createInitialState(world, scene),
      { type: 'choose', index: 0 },
    ).state;
    const finished = runStep({ scene }, afterFirstChoice, { type: 'choose', index: 0 }).state;

    expect(finished.activeDialogue).toBeNull();
  });
});
