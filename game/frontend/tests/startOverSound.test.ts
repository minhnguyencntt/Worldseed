import '@testing-library/jest-dom/vitest';
import { createElement } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StartOverDialog } from '../src/components/StartOverDialog';
import { useUiStore } from '../src/store/uiStore';
import { play } from '../src/runtime/sfx';
import { startOver } from '../src/runtime/startOver';

// The only external dependency is the audio output: `play` from sfx.ts is replaced by a spy.
// The real StartOverDialog, the real startOverSound and the real uiStore run unmodified.
vi.mock('../src/runtime/sfx', () => ({ play: vi.fn() }));

const playMock = vi.mocked(play);

beforeEach(() => {
  playMock.mockClear();
  useUiStore.setState({ soundEnabled: true });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('start over sound (StartOverDialog)', () => {
  describe('silent on cancel', () => {
    it('plays nothing on cancel: Given the Start over dialog is open, when the player clicks Cancel, then play is never called', () => {
      // Given the Start over dialog is open and sound is enabled
      useUiStore.setState({ soundEnabled: true });
      const onCancel = vi.fn();
      const onConfirm = vi.fn();
      render(createElement(StartOverDialog, { open: true, onCancel, onConfirm }));

      // When the player clicks Cancel
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

      // Then no start-over sound plays and the dialog only reports the cancel
      expect(playMock).not.toHaveBeenCalled();
      expect(onCancel).toHaveBeenCalledTimes(1);
      expect(onConfirm).not.toHaveBeenCalled();
    });
  });

  describe('plays on confirm', () => {
    it('plays start-over once: Given the Start over dialog is open and sound is enabled, when the player clicks Start over, then play is called exactly once with start-over', () => {
      // Given the Start over dialog is open and sound is enabled
      useUiStore.setState({ soundEnabled: true });
      const onCancel = vi.fn();
      const onConfirm = vi.fn();
      render(createElement(StartOverDialog, { open: true, onCancel, onConfirm }));

      // When the player clicks the Start over confirm button
      fireEvent.click(screen.getByRole('button', { name: 'Start over' }));

      // Then the start-over sound plays exactly once, before the reset is requested
      expect(playMock).toHaveBeenCalledTimes(1);
      expect(playMock).toHaveBeenCalledWith('start-over');
      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(playMock.mock.invocationCallOrder[0]).toBeLessThan(onConfirm.mock.invocationCallOrder[0]);
    });
  });

  describe('mute is applied by sfx play', () => {
    it('requests the sound when muted: Given soundEnabled is false, when the player clicks Start over, then play is called once and the mute check happens inside sfx play', () => {
      // Given sound is muted and the dialog is open
      useUiStore.setState({ soundEnabled: false });
      const onCancel = vi.fn();
      const onConfirm = vi.fn();
      render(createElement(StartOverDialog, { open: true, onCancel, onConfirm }));

      // When the player clicks the Start over confirm button
      fireEvent.click(screen.getByRole('button', { name: 'Start over' }));

      // Then the dialog hands the start-over sound to sfx play once (sfx itself is mocked here, so the mute gate is not exercised), and the reset is still requested
      expect(playMock).toHaveBeenCalledTimes(1);
      expect(playMock).toHaveBeenCalledWith('start-over');
      expect(onConfirm).toHaveBeenCalledTimes(1);
    });
  });

  describe('startOver itself does not play the sound', () => {
    it('plays nothing from startOver: Given sound is enabled, when startOver runs, then play is never called so the confirm sound is not doubled', () => {
      // Given sound is enabled
      useUiStore.setState({ soundEnabled: true });

      // When the real startOver runs
      startOver();

      // Then no sound is played from startOver; the dialog confirm is the single entry point
      expect(playMock).not.toHaveBeenCalled();
    });
  });
});
