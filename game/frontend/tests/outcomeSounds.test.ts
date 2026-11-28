import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameState } from '@game/state/types';
import { playOutcomeSounds } from '../src/runtime/outcomeSounds';

// The world manifest audio list is the source of truth for outcome sound ids.
// Mock only this external content module; the code under test is the real playOutcomeSounds.
vi.mock('../src/runtime/content', () => ({
  manifest: {
    assets: [
      { id: 'audio:sfx-pickup', type: 'audio' },
      { id: 'audio:sfx-nothing-found', type: 'audio' },
      { id: 'audio:sfx-door-open', type: 'audio' },
      { id: 'audio:sfx-door-close', type: 'audio' },
      { id: 'audio:sfx-secret-reveal', type: 'audio' },
    ],
  },
}));

// playOutcomeSounds only reads inventory; a partial state with the real GameState shape for that field.
function stateWithInventory(inventory: string[]): GameState {
  return { inventory } as unknown as GameState;
}

describe('outcome sounds', () => {
  let play: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    play = vi.fn();
  });

  it('plays pickup once when inventory gains an item', () => {
    // Given inventory gains one id during a search action that ran
    const before = stateWithInventory([]);
    const after = stateWithInventory(['old-key']);
    // When outcome sounds are played with sound enabled
    playOutcomeSounds(before, after, 'search', true, play, true);
    // Then only the pickup sound is played, exactly once
    expect(play).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledWith('pickup');
    expect(play).not.toHaveBeenCalledWith('nothing-found');
  });

  it('plays nothing-found only for an empty ran search', () => {
    // Given identical before and after states (the search added nothing)
    const same = stateWithInventory(['old-key']);
    // When a search ran with sound enabled
    playOutcomeSounds(same, same, 'search', true, play, true);
    // Then the nothing-found sound is played exactly once
    expect(play).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledWith('nothing-found');
  });

  it('plays nothing for a search that did not run', () => {
    // Given identical before and after states and a search that did not run
    const same = stateWithInventory([]);
    // When outcome sounds are played for the search with ran false
    playOutcomeSounds(same, same, 'search', false, play, true);
    // Then play is never called
    expect(play).not.toHaveBeenCalled();
  });

  it.each(['inspect', 'push', 'leave'])(
    'never plays nothing-found for the %s action, even when it changes nothing',
    (actionId) => {
      // Given identical before and after states for a non-search action that ran
      const same = stateWithInventory([]);
      // When outcome sounds are played for that action with sound enabled
      playOutcomeSounds(same, same, actionId, true, play, true);
      // Then play is never called
      expect(play).not.toHaveBeenCalled();
    },
  );

  it('never plays nothing-found for a blocked action', () => {
    // Given identical before and after states for a leave action that did not run (blocked)
    const same = stateWithInventory([]);
    // When outcome sounds are played for the blocked action
    playOutcomeSounds(same, same, 'leave', false, play, true);
    // Then play is never called
    expect(play).not.toHaveBeenCalled();
  });

  it('plays no outcome sound when soundEnabled is false', () => {
    // Given pickup and empty-search outcomes while muted
    const empty = stateWithInventory([]);
    const withKey = stateWithInventory(['old-key']);
    // When outcome sounds are played with soundEnabled false
    playOutcomeSounds(empty, withKey, 'search', true, play, false);
    playOutcomeSounds(empty, empty, 'search', true, play, false);
    // Then play is never called
    expect(play).not.toHaveBeenCalled();
  });
});

describe('new: outcome sounds once', () => {
  it('search found plays pickup once, empty plays nothing-found once', () => {
    const play = vi.fn();
    const empty = stateWithInventory([]);

    playOutcomeSounds(empty, stateWithInventory(['old-key']), 'search', true, play, true);
    expect(play.mock.calls).toEqual([['pickup']]);

    play.mockClear();
    playOutcomeSounds(empty, empty, 'search', true, play, true);
    expect(play.mock.calls).toEqual([['nothing-found']]);
  });
});
