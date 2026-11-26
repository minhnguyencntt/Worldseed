// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HeaderOverlay } from '../src/components/HeaderOverlay';
import { useUiStore } from '../src/store/uiStore';
import { roundFixture } from './fixtures/api';

// Mirrors GET /round/current: an OPEN or CLOSED round, or no round at all.
// The store keeps "no round" as undefined (client.getCurrentRound maps 404 to null,
// and the store turns null into undefined), so the no-round case uses undefined.
const closedRound = { ...roundFixture, status: 'CLOSED' } as const;
const openRound = { ...roundFixture, status: 'OPEN' } as const;

function setRound(round: typeof roundFixture | undefined) {
  // The round is set directly in uiStore; the store is settled (not loading, no error).
  useUiStore.setState({ round, roundLoading: false, roundError: undefined });
}

function suggestButton() {
  return screen.getByRole('button', { name: 'Suggest what happens next' });
}

describe('HeaderOverlay Suggest button reason per round state', () => {
  beforeEach(() => {
    useUiStore.setState(useUiStore.getInitialState(), true);
  });

  afterEach(() => {
    cleanup();
  });

  it('Given no round, when the header renders, then the Suggest button is disabled and "No round is open" sits in the header row', () => {
    // Given no round is set in uiStore,
    setRound(undefined);
    // when the header renders,
    const { container } = render(<HeaderOverlay />);
    const header = screen.getByTestId('header-bar');
    // then the Suggest button has the disabled attribute,
    expect(suggestButton()).toBeDisabled();
    // and the reason text is rendered next to it in the same header row.
    expect(within(header).getByText('No round is open')).toBeInTheDocument();
    expect(container.querySelector('#suggest-reason')).not.toBeNull();
  });

  it('Given a CLOSED round, when the header renders, then the Suggest button is disabled and "The round is closed" sits in the header row', () => {
    // Given the current round is CLOSED,
    setRound(closedRound);
    // when the header renders,
    const { container } = render(<HeaderOverlay />);
    const header = screen.getByTestId('header-bar');
    // then the Suggest button has the disabled attribute,
    expect(suggestButton()).toBeDisabled();
    // and the reason text is rendered next to it in the same header row.
    expect(within(header).getByText('The round is closed')).toBeInTheDocument();
    expect(container.querySelector('#suggest-reason')).not.toBeNull();
  });

  it('Given an OPEN round, when the header renders, then the Suggest button is enabled and no reason is rendered', () => {
    // Given the current round is OPEN,
    setRound(openRound);
    // when the header renders,
    const { container } = render(<HeaderOverlay />);
    // then the Suggest button is enabled,
    expect(suggestButton()).toBeEnabled();
    // and no element with id "suggest-reason" is rendered.
    expect(container.querySelector('#suggest-reason')).toBeNull();
  });
});
