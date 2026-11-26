// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameStore } from '../src/store/gameStore';

// PhaserHost is replaced so no canvas or Phaser runtime is created in jsdom.
vi.mock('../src/components/PhaserHost', () => ({
  PhaserHost: () => <div data-testid="phaser-stub" />,
}));

// The 'phaser' module and the scene class are external; GameScreen imports them at load time,
// which touches canvas APIs jsdom does not implement. Both are replaced here.
vi.mock('../src/phaser/BootScene', () => ({ BootScene: class BootScene {} }));
vi.mock('phaser', () => ({
  default: { AUTO: 0, Scale: { FIT: 3, CENTER_BOTH: 1 }, Game: class {}, Scene: class {} },
}));

import { GameScreen } from '../src/components/GameScreen';

describe('GameScreen mounts GameTabs outside StoryPanel', () => {
  beforeEach(() => {
    // StoryPanel renders nothing until the game store holds a state, so seed it.
    useGameStore.setState({ state: null });
    useGameStore.getState().hydrate();
  });

  afterEach(() => {
    cleanup();
    useGameStore.setState({ state: null });
  });

  it('renders the tablist', () => {
    // Given GameScreen is rendered with PhaserHost stubbed,
    // when the screen mounts,
    // then the GameTabs tablist is in the document.
    render(<GameScreen />);
    expect(screen.getByRole('tablist')).toBeInTheDocument();
  });

  it('keeps the tablist outside StoryPanel', () => {
    // Given GameScreen is rendered,
    // when the tablist and the StoryPanel root are located,
    // then the StoryPanel root does not contain the tablist.
    const { container } = render(<GameScreen />);
    const tablist = screen.getByRole('tablist');
    const storyPanelRoot = container.querySelector('.story-content');
    expect(storyPanelRoot).not.toBeNull();
    expect(storyPanelRoot!.contains(tablist)).toBe(false);
  });
});
