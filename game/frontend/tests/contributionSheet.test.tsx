// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listMine } from '../src/api/client';
import { ContributionSheet } from '../src/components/ContributionSheet';
import { HeaderOverlay } from '../src/components/HeaderOverlay';
import { useUiStore } from '../src/store/uiStore';
import { contributionFixture, roundFixture } from './fixtures/api';

// All network calls are mocked: the sheet's history loader must never reach a real server.
vi.mock('../src/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/api/client')>()),
  submitContribution: vi.fn(),
  listMine: vi.fn(),
}));

const listMineMock = vi.mocked(listMine);

const NOW_ISO = '2026-01-01T00:00:00.000Z';

describe('ContributionSheet round header', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW_ISO));
    listMineMock.mockReset();
    listMineMock.mockResolvedValue([contributionFixture]);
    useUiStore.setState(useUiStore.getInitialState(), true);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('renders title, round and time left from uiStore.round', () => {
    // Given the round is round 3 and ends 1 hour, 2 minutes and 3 seconds from now
    const round = {
      ...roundFixture,
      number: 3,
      ends_at: new Date(Date.now() + 3_723_000).toISOString(),
    };
    useUiStore.setState({ round, roundLoading: false, roundError: undefined });

    // And the header shows the countdown for that same round
    const header = render(<HeaderOverlay />);
    const headerCountdown = screen.getByRole('timer').textContent;
    expect(headerCountdown).toBe('01:02:03');
    header.unmount();

    // When the contribution sheet is open
    render(<ContributionSheet open onClose={vi.fn()} roundId={round.id} />);

    // Then the title is shown
    expect(screen.getByRole('heading', { name: /suggest what happens next/i })).toBeTruthy();
    // And the round number is shown
    expect(screen.getByText('Round 3')).toBeTruthy();
    // And the time left uses the same countdown text as the header
    expect(screen.getByText(`Time left ${headerCountdown}`)).toBeTruthy();
  });

  it('omits round and time lines when uiStore.round is null', () => {
    // Given there is no round in the store
    useUiStore.setState({ round: undefined });

    // When the contribution sheet is open
    render(<ContributionSheet open onClose={vi.fn()} roundId={roundFixture.id} />);

    // Then the title is still shown
    expect(screen.getByRole('heading', { name: /suggest what happens next/i })).toBeTruthy();
    // And no round number or time left line is rendered
    expect(screen.queryByText(/^Round \d+$/)).toBeNull();
    expect(screen.queryByText(/Time left/)).toBeNull();
  });
});
