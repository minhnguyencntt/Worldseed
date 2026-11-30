// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StoryPanel } from '../src/components/StoryPanel';
import { useGameStore } from '../src/store/gameStore';
import { KIT_INK, KIT_SURFACE } from '../src/theme/pairs';
import { contrastRatio } from '../src/theme/contrast';
import type { GameState } from '../../src/state/types';

const norm = (c: string): string => {
  const e = document.createElement('span');
  e.style.color = c;
  return e.style.color;
};

// The scene is replaced with one DialogueNode so the store's activeDialogue pointer selects it.
// StoryPanel reads the node through getActiveNode(state, scene) and the scene from runtime/content.
// Phaser is not imported by StoryPanel, so it is not mocked.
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
          text: 'Tidy your room.',
          choices: [{ text: 'OK' }],
        },
      ],
    },
  };
});

// Seeds the shared game store the way the app does: hydrate a fresh state, then point it at the patch.
function seed(patch: Partial<GameState> = {}) {
  useGameStore.getState().hydrate();
  useGameStore.getState().setState((prev) => ({ ...prev, activeDialogue: 'n1', ...patch }));
}

describe('StoryPanel narration', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders speaker and body of the active DialogueNode', () => {
    // Given the store's activeDialogue is 'n1', a node spoken by 'Mum' with the text 'Tidy your room.',
    // when StoryPanel renders,
    // then the speaker and the body both appear, and when activeDialogue is null no narration element renders.
    seed();
    render(<StoryPanel />);

    expect(screen.getByText('Mum')).toBeTruthy();
    expect(screen.getByText('Tidy your room.')).toBeTruthy();

    cleanup();
    seed({ activeDialogue: null });
    const { container } = render(<StoryPanel />);

    expect(container.querySelector('.narration')).toBeNull();
  });

  it('narration uses the narration token at 4.5:1', () => {
    // Given the narration body 'Tidy your room.' is rendered on the story panel,
    // when its inline colour is read,
    // then it equals var(--theme-text), the storyPanel text token is the one it stands for,
    // and that token's WCAG contrast against the storyPanel background is at least 4.5.
    seed();
    render(<StoryPanel />);

    const el = screen.getByText('Tidy your room.');
    expect(norm(el.style.color)).toBe(norm(KIT_INK.text));
    expect(contrastRatio(KIT_INK.text, KIT_SURFACE.parchment)).toBeGreaterThanOrEqual(4.5);
  });
});
