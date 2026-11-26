// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HeaderOverlay } from '../src/components/HeaderOverlay';
import { useUiStore } from '../src/store/uiStore';
import { roundFixture } from './fixtures/api';

// Round states as the store holds them after GET /round/current:
// an OPEN round, a CLOSED round, or no round (the store keeps "no round" as
// undefined; the header reads it as null through `round ?? null`).
const openRound = { ...roundFixture, status: 'OPEN' } as const;
const closedRound = { ...roundFixture, status: 'CLOSED' } as const;

function suggestButton() {
  return screen.getByRole('button', { name: 'Suggest what happens next' });
}

describe('HeaderOverlay Suggest click sets the contribution modal only when enabled', () => {
  beforeEach(() => {
    // Reset the modal and set the round directly in uiStore; no network is used.
    useUiStore.setState({ modal: null, round: openRound });
  });

  afterEach(() => {
    cleanup();
    useUiStore.setState(useUiStore.getInitialState(), true);
  });

  describe('given an OPEN round', () => {
    beforeEach(() => {
      useUiStore.setState({ modal: null, round: openRound });
    });

    it('Given an OPEN round, when Suggest is clicked, then the modal is set to contribution', () => {
      // Given the round is OPEN and the header is rendered,
      render(<HeaderOverlay />);
      const button = suggestButton();
      expect(button).toBeEnabled();
      // when the Suggest button is clicked,
      fireEvent.click(button);
      // then the contribution modal is opened.
      expect(useUiStore.getState().modal).toBe('contribution');
    });
  });

  describe('given a disabled round state', () => {
    it('Given no round, when Suggest is clicked, then the modal stays null', () => {
      // Given no round is set in uiStore,
      useUiStore.setState({ modal: null, round: null as unknown as undefined });
      render(<HeaderOverlay />);
      const button = suggestButton();
      expect(button).toBeDisabled();
      // when the disabled Suggest button is clicked,
      fireEvent.click(button);
      // then the modal is still null.
      expect(useUiStore.getState().modal).toBeNull();
    });

    it('Given a CLOSED round, when Suggest is clicked, then the modal stays null', () => {
      // Given the round is CLOSED,
      useUiStore.setState({ modal: null, round: closedRound });
      render(<HeaderOverlay />);
      const button = suggestButton();
      expect(button).toBeDisabled();
      // when the disabled Suggest button is clicked,
      fireEvent.click(button);
      // then the modal is still null.
      expect(useUiStore.getState().modal).toBeNull();
    });
  });
});
