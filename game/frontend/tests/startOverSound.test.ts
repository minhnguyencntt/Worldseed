import '@testing-library/jest-dom/vitest';
import { createElement } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StartOverDialog } from '../src/components/StartOverDialog';
import { useGameStore } from '../src/store/gameStore';
import { useSessionStore } from '../src/store/sessionStore';
import { useUiStore } from '../src/store/uiStore';
import { play } from '../src/runtime/sfx';
import { startOver } from '../src/runtime/startOver';
import { SESSION_KEY } from '../src/runtime/sessionSnapshot';
import { STORAGE_KEY } from '../src/runtime/storage';

// The only external dependency is the audio output: `play` from sfx.ts is replaced by a spy.
// The real StartOverDialog, the real startOver, the real startOverSound and the real stores run unmodified.
vi.mock('../src/runtime/sfx', () => ({ play: vi.fn() }));

const playMock = vi.mocked(play);

// The sound id the product plays. 'start-over' is the only start-over entry in the SoundId set.
const START_OVER_SOUND = 'start-over';

beforeEach(() => {
  playMock.mockClear();
  useUiStore.setState({ soundEnabled: true });
  globalThis.localStorage?.setItem(SESSION_KEY, '{"saved":true}');
  globalThis.localStorage?.setItem(STORAGE_KEY, '{"saved":true}');
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('start over sound (StartOverDialog + startOver)', () => {
  describe('silent on cancel', () => {
    it('plays nothing on cancel: Given the Start over dialog is open, when the player clicks Cancel, then play is never called and the stores are not reset', () => {
      // Given the Start over dialog is open and sound is enabled, wired to the real startOver
      useUiStore.setState({ soundEnabled: true });
      const resetSpy = vi.spyOn(useSessionStore.getState(), 'reset');
      render(createElement(StartOverDialog, { open: true, onCancel: vi.fn(), onConfirm: startOver }));

      // When the player clicks Cancel
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

      // Then no start-over sound plays and the reset never runs
      expect(playMock).not.toHaveBeenCalled();
      expect(resetSpy).not.toHaveBeenCalled();
    });
  });

  describe('plays on confirm', () => {
    it('plays start-over once before the stores reset: Given the Start over dialog is open and sound is enabled, when the player clicks Start over, then play is called exactly once and before the session and game store resets', () => {
      // Given the Start over dialog is open and sound is enabled, wired to the real startOver
      useUiStore.setState({ soundEnabled: true });
      const sessionResetSpy = vi.spyOn(useSessionStore.getState(), 'reset');
      const gameSetStateSpy = vi.spyOn(useGameStore, 'setState');
      render(createElement(StartOverDialog, { open: true, onCancel: vi.fn(), onConfirm: startOver }));

      // When the player clicks the Start over confirm button
      fireEvent.click(screen.getByRole('button', { name: 'Start over' }));

      // Then the start-over sound plays exactly once, and before both stores are reset
      expect(playMock).toHaveBeenCalledTimes(1);
      expect(playMock).toHaveBeenCalledWith(START_OVER_SOUND);
      expect(sessionResetSpy).toHaveBeenCalledTimes(1);
      expect(gameSetStateSpy).toHaveBeenCalled();
      expect(playMock.mock.invocationCallOrder[0]).toBeLessThan(sessionResetSpy.mock.invocationCallOrder[0]);
      expect(playMock.mock.invocationCallOrder[0]).toBeLessThan(gameSetStateSpy.mock.invocationCallOrder[0]);
    });

    it('removes both saved session keys: Given a saved session exists, when the player confirms Start over, then the session and game state keys are removed as before', () => {
      // Given a saved session exists in localStorage
      expect(globalThis.localStorage.getItem(SESSION_KEY)).not.toBeNull();
      expect(globalThis.localStorage.getItem(STORAGE_KEY)).not.toBeNull();

      // When the player confirms Start over
      render(createElement(StartOverDialog, { open: true, onCancel: vi.fn(), onConfirm: startOver }));
      fireEvent.click(screen.getByRole('button', { name: 'Start over' }));

      // Then both saved keys are removed and the sound played once
      expect(globalThis.localStorage.getItem(SESSION_KEY)).toBeNull();
      expect(globalThis.localStorage.getItem(STORAGE_KEY)).toBeNull();
      expect(playMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('mute is applied by sfx play', () => {
    it('requests the sound when muted: Given soundEnabled is false, when the player clicks Start over, then play is called once and the mute check happens inside sfx play', () => {
      // Given sound is muted and the dialog is open, wired to the real startOver
      useUiStore.setState({ soundEnabled: false });
      render(createElement(StartOverDialog, { open: true, onCancel: vi.fn(), onConfirm: startOver }));

      // When the player clicks the Start over confirm button
      fireEvent.click(screen.getByRole('button', { name: 'Start over' }));

      // Then the start-over sound is handed to sfx play once (sfx itself is mocked here, so the mute gate is not exercised), and the reset still happens
      expect(playMock).toHaveBeenCalledTimes(1);
      expect(playMock).toHaveBeenCalledWith(START_OVER_SOUND);
      expect(globalThis.localStorage.getItem(SESSION_KEY)).toBeNull();
    });
  });

  describe('startOver plays the sound once', () => {
    it('plays once from startOver: Given sound is enabled, when startOver runs, then play is called exactly once with start-over', () => {
      // Given sound is enabled
      useUiStore.setState({ soundEnabled: true });

      // When the real startOver runs
      startOver();

      // Then the start-over sound plays exactly once
      expect(playMock).toHaveBeenCalledTimes(1);
      expect(playMock).toHaveBeenCalledWith(START_OVER_SOUND);
    });
  });
});
