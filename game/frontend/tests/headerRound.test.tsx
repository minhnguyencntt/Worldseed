import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HeaderOverlay } from '../src/components/HeaderOverlay';
import { useUiStore } from '../src/store/uiStore';
import { roundFixture } from './fixtures/api';

// The world title comes from bundled YAML; mock the module so the header test
// does not depend on the content build.
vi.mock('../src/runtime/content', () => ({
  world: { id: 'the-boys-room', title: 'The Boys Room' },
}));

const NOW_ISO = '2026-11-26T10:00:00Z';
const NOW_MS = Date.parse(NOW_ISO);

function endsInSeconds(seconds: number): string {
  return new Date(NOW_MS + seconds * 1000).toISOString();
}

describe('HeaderOverlay round status', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW_ISO));
    // The store starts with roundLoading true; a settled, empty store is the baseline.
    useUiStore.setState({ round: undefined, roundLoading: false, roundError: undefined });
  });

  afterEach(() => {
    cleanup();
    useUiStore.setState({ round: undefined });
    vi.useRealTimers();
  });

  it('shows Open and HH:MM:SS to ends_at when OPEN', () => {
    useUiStore.setState({
      round: { ...roundFixture, status: 'OPEN', ends_at: endsInSeconds(3723) },
    });

    render(<HeaderOverlay />);

    expect(screen.getByText('Open')).toBeInTheDocument();
    expect(screen.getByRole('timer')).toHaveTextContent('01:02:03');
  });

  it('shows Closed when CLOSED', () => {
    useUiStore.setState({
      round: { ...roundFixture, status: 'CLOSED' },
    });

    render(<HeaderOverlay />);

    expect(screen.getByText('Closed')).toBeInTheDocument();
  });

  it('shows No round when round is null', () => {
    // The store's "no round" value is undefined (loadRound sets it on a 404).
    useUiStore.setState({ round: undefined });

    render(<HeaderOverlay />);

    expect(screen.getByText('No active round')).toBeInTheDocument();
  });

  it('countdown shows 00:00:00 once ends_at has passed', () => {
    useUiStore.setState({
      round: { ...roundFixture, status: 'OPEN', ends_at: endsInSeconds(-5) },
    });

    render(<HeaderOverlay />);

    act(() => {
      vi.advanceTimersByTime(1000);
    });

    expect(screen.getByRole('timer')).toHaveTextContent('00:00:00');
  });
});
