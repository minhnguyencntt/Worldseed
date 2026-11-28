import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameEvent } from '@game/state/types';
import { playOutcomeSounds } from '../src/runtime/outcomeSounds';

// The world manifest audio list is the source of truth for outcome sound ids.
// Mock only this external content module; the code under test is the real playOutcomeSounds.
vi.mock('../src/runtime/content', () => ({
  manifest: {
    assets: [
      { id: 'audio:sfx-pickup', type: 'audio' },
      { id: 'audio:sfx-nothing-found', type: 'audio' },
      { id: 'audio:sfx-secret-reveal', type: 'audio' },
    ],
  },
}));

const addItemEvent = { type: 'add_item', item: 'key' } as unknown as GameEvent;
const emptySearchEvents: GameEvent[] = [];
const secretDoorRevealEvent = {
  type: 'set_flag',
  flag: 'secret_door_open',
  value: true,
} as unknown as GameEvent;

describe('outcome sounds', () => {
  let play: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    play = vi.fn();
  });

  it('plays the pickup manifest id once when an add_item event occurs', () => {
    // Given an add_item event and sound enabled
    // When outcome sounds are played
    playOutcomeSounds([addItemEvent], play, true);
    // Then the pickup sound is played exactly once
    expect(play).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledWith('pickup');
  });

  it('plays the nothing-found manifest id once when a search result is empty', () => {
    // Given an empty search result and sound enabled
    // When outcome sounds are played
    playOutcomeSounds(emptySearchEvents, play, true);
    // Then the nothing-found sound is played exactly once
    expect(play).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledWith('nothing-found');
  });

  it('plays the secret-reveal manifest id once when the secret door is revealed', () => {
    // Given a secret door reveal event and sound enabled
    // When outcome sounds are played
    playOutcomeSounds([secretDoorRevealEvent], play, true);
    // Then the secret reveal sound is played exactly once
    expect(play).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledWith('secret-reveal');
  });

  it('plays no outcome sound when soundEnabled is false', () => {
    // Given pickup, nothing-found and secret reveal outcomes while muted
    // When outcome sounds are played with soundEnabled false
    playOutcomeSounds([addItemEvent], play, false);
    playOutcomeSounds(emptySearchEvents, play, false);
    playOutcomeSounds([secretDoorRevealEvent], play, false);
    // Then play is never called
    expect(play).not.toHaveBeenCalled();
  });
});
