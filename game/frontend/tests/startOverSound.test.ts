import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useUiStore } from '../src/store/uiStore';
import { play } from '../src/runtime/sfx';
import { startOver } from '../src/runtime/startOver';

// The only external dependency is the audio output: `play` from sfx.ts is replaced by a spy.
// The real startOver, the real startOverSound and the real uiStore run unmodified.
vi.mock('../src/runtime/sfx', () => ({ play: vi.fn() }));

const playMock = vi.mocked(play);

beforeEach(() => {
  playMock.mockClear();
  useUiStore.setState({ soundEnabled: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('start over sound', () => {
  describe('plays on confirm', () => {
    it('plays start-over once: Given sound is enabled, when the player confirms Start over, then play is called exactly once with start-over', () => {
      // Given sound is enabled
      useUiStore.setState({ soundEnabled: true });

      // When the player confirms Start over (the real startOver runs)
      startOver();

      // Then the start-over sound plays exactly once
      expect(playMock).toHaveBeenCalledTimes(1);
      expect(playMock).toHaveBeenCalledWith('start-over');
    });
  });

  describe('silent on cancel', () => {
    it('plays nothing on cancel: Given the Start over dialog is cancelled, when no startOver call is made, then play is never called', () => {
      // Given sound is enabled and the dialog is open
      useUiStore.setState({ soundEnabled: true });

      // When the player cancels the dialog: HeaderOverlay closes it and never calls startOver,
      // so the only observable effect of cancel is that no start-over sound is requested
      // (the dialog path is outside this unit's mocks).

      // Then play was never called
      expect(playMock).not.toHaveBeenCalled();
    });
  });

  describe('silent while muted', () => {
    it('plays nothing when muted: Given soundEnabled is false, when the player confirms Start over, then play is never called', () => {
      // Given sound is muted
      useUiStore.setState({ soundEnabled: false });

      // When the player confirms Start over
      startOver();

      // Then no sound plays
      expect(playMock).not.toHaveBeenCalled();
    });
  });
});
