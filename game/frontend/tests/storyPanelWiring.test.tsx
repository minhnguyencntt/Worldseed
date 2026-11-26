// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SceneDef, WorldDef } from '@game/state/types';
import { StoryPanel } from '../src/components/StoryPanel';
import { useGameStore } from '../src/store/gameStore';

// The bundled content is replaced by a fixed scene so the dialogue node is known to the test.
// StoryPanel resolves its active node from this scene, so the node must live here.
vi.mock('../src/runtime/content', (): { world: WorldDef; scene: SceneDef } => {
  const world: WorldDef = {
    id: 'test-world',
    title: 'Test World',
    startScene: 'test-room',
    scenes: ['test-room'],
    characters: [],
    flags: [],
  };
  const scene: SceneDef = {
    id: 'test-room',
    title: 'Test Room',
    objects: [],
    openingDialogue: 'mum-dinner',
    dialogue: [
      {
        id: 'mum-dinner',
        speaker: 'Mum',
        text: 'Dinner is ready.',
        choices: [{ text: 'Come down' }, { text: 'Stay put' }],
      },
    ],
  };
  return { world, scene };
});

describe('storyPanelWiring tests', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders narration before choice Buttons', () => {
    // Given the active dialogue node 'mum-dinner' with narration 'Dinner is ready.'
    // and the choices 'Come down' then 'Stay put',
    // when StoryPanel renders from the store,
    // then the narration line comes before both choice Buttons,
    // and the Buttons appear in array order.
    useGameStore.getState().hydrate();
    useGameStore.getState().setState((prev) => ({ ...prev, activeDialogue: 'mum-dinner' }));

    render(<StoryPanel />);

    const narration = screen.getByText('Dinner is ready.');
    const comeDown = screen.getByRole('button', { name: 'Come down' });
    const stayPut = screen.getByRole('button', { name: 'Stay put' });

    expect(narration.compareDocumentPosition(comeDown) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(narration.compareDocumentPosition(stayPut) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(comeDown.compareDocumentPosition(stayPut) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('renders no choice Button when activeDialogue is null', () => {
    // Given the same dialogue node 'mum-dinner' with choices 'Come down' and 'Stay put',
    // but no active dialogue (activeDialogue is null),
    // when StoryPanel renders from the store,
    // then neither choice appears as a Button,
    // and no Button carries a DialogueChoice text.
    useGameStore.getState().hydrate();
    useGameStore.getState().setState((prev) => ({ ...prev, activeDialogue: null }));

    render(<StoryPanel />);

    expect(screen.queryByRole('button', { name: 'Come down' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Stay put' })).toBeNull();
    const choiceTexts = ['Come down', 'Stay put'];
    const buttonNames = screen.queryAllByRole('button').map((b) => b.textContent ?? '');
    for (const text of choiceTexts) {
      expect(buttonNames).not.toContain(text);
    }
  });
});
