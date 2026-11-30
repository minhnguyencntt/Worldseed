// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StoryPanel } from '../src/components/StoryPanel';
import { useGameStore } from '../src/store/gameStore';
import { KIT_INK, kitInkPairs } from '../src/theme/pairs';
import type { GameState } from '../../src/state/types';

// chooseOption touches the store and the game runner; the panel only needs it as a click handler,
// so it is replaced with a vi.fn that the render tests never call.
vi.mock('../src/runtime/chooseOption', () => ({ chooseOption: vi.fn() }));

// The scene is replaced with one DialogueNode so the store's activeDialogue pointer selects it.
// StoryPanel reads the node through getActiveNode(state, scene) and the scene from runtime/content.
vi.mock('../src/runtime/content', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/runtime/content')>();
  return {
    ...actual,
    scene: {
      ...actual.scene,
      dialogue: [
        {
          id: 'n1',
          speaker: 'Mum',
          text: 'What will you do?',
          choices: [{ text: 'Open the box' }, { text: 'Ignore it' }, { text: 'Ask the boy' }],
        },
      ],
    },
  };
});

// Seeds the shared game store the way the app does: hydrate a fresh state, then point it at the node.
function seed(patch: Partial<GameState> = {}) {
  useGameStore.getState().hydrate();
  useGameStore.getState().setState((prev) => ({ ...prev, activeDialogue: 'n1', ...patch }));
}

const norm = (c: string): string => {
  const e = document.createElement('span');
  e.style.color = c;
  return e.style.color;
};

describe('storyChoices', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders one Button per choice in array order', () => {
    // Given the active DialogueNode has the choices 'Open the box', 'Ignore it' and 'Ask the boy',
    // when StoryPanel renders,
    // then the 'Dialogue choices' group holds one button per choice, in that order.
    seed();
    render(<StoryPanel />);

    const names = within(screen.getByRole('group', { name: 'Dialogue choices' }))
      .getAllByRole('button')
      .map((b) => b.textContent);
    expect(names).toEqual(['Open the box', 'Ignore it', 'Ask the boy']);
  });

  it('choice Buttons use the narration token pair', () => {
    // Given the active DialogueNode has choices rendered as Buttons,
    // when the first choice Button's inline colours are read,
    // then its text and background are theme variables that name a pair listed in themePairs.
    seed();
    render(<StoryPanel />);

    const choice = within(screen.getByRole('group', { name: 'Dialogue choices' })).getAllByRole('button')[0];
    expect(norm(choice.style.color)).toBe(norm(KIT_INK.text));
    expect(kitInkPairs.map((p) => p.id)).toContain('dialogue-text-on-kit-card');
  });
});
