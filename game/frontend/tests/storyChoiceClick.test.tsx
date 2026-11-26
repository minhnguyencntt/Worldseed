// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StoryPanel } from '../src/components/StoryPanel';
import { useGameStore } from '../src/store/gameStore';
import { chooseOption } from '../src/runtime/chooseOption';
import type { GameState } from '../../src/state/types';

// chooseOption is replaced with a vi.fn so the click can be observed without touching the game core,
// the backend or a browser.
vi.mock('../src/runtime/chooseOption', () => ({ chooseOption: vi.fn() }));

// The scene is replaced with one DialogueNode so the store's activeDialogue pointer selects it.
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

describe('storyChoiceClick', () => {
  beforeEach(() => {
    vi.mocked(chooseOption).mockClear();
  });

  afterEach(() => {
    cleanup();
  });

  it('chooseOption receives the pressed choice index', () => {
    // Given the active DialogueNode has the choices 'Open the box', 'Ignore it' and 'Ask the boy',
    // when the 'Ignore it' Button is pressed,
    // then chooseOption is called exactly once with index 1.
    seed();
    render(<StoryPanel />);

    fireEvent.click(screen.getByRole('button', { name: 'Ignore it' }));
    expect(chooseOption).toHaveBeenCalledTimes(1);
    expect(chooseOption).toHaveBeenCalledWith(1);
  });

  it('each choice Button calls chooseOption with its own index in turn', () => {
    // Given the active DialogueNode has three choices,
    // when each Button is pressed in turn,
    // then chooseOption is called with 0, 1 and 2, each once.
    seed();
    render(<StoryPanel />);

    fireEvent.click(screen.getByRole('button', { name: 'Open the box' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ignore it' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ask the boy' }));

    expect(chooseOption).toHaveBeenCalledTimes(3);
    expect(vi.mocked(chooseOption).mock.calls).toEqual([[0], [1], [2]]);
  });
});
