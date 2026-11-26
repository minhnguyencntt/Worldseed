// @vitest-environment jsdom
// Scenario: the contribution sheet and the header show the same countdown for the same round.
// Given the HTTP client is mocked and the round in uiStore ends at 2026-11-26T10:05:00Z,
// When the header and the contribution sheet are rendered at the same clock,
// Then the time shown in the sheet equals the header countdown at 0 seconds and after 65 seconds.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listMine, submitContribution } from '../src/api/client';
import { ContributionSheet } from '../src/components/ContributionSheet';
import { HeaderOverlay } from '../src/components/HeaderOverlay';
import { useUiStore } from '../src/store/uiStore';
import { roundFixture } from './fixtures/api';

// The HTTP client is mocked: no backend is called. Constants stay real so the sheet imports resolve.
vi.mock('../src/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/api/client')>()),
  listMine: vi.fn(async () => []),
  submitContribution: vi.fn(),
}));

// The world title comes from bundled YAML; mock it so the test does not depend on the content build.
vi.mock('../src/runtime/content', () => ({
  world: { id: 'the-boys-room', title: 'The Boys Room' },
}));

const NOW_ISO = '2026-11-26T10:00:00Z';
const ROUND_ENDS_AT = '2026-11-26T10:05:00Z';

// Reads the header countdown from the header's own container. The open Radix dialog marks the
// header aria-hidden, so role queries on screen would miss it.
function headerTimeText(container: HTMLElement): string {
  return container.querySelector('[role="timer"]')?.textContent ?? '';
}

// Extracts the HH:MM:SS value from the sheet's "Time left HH:MM:SS" line.
function sheetTimeText(): string {
  const line = screen.getByText(/^Time left /).textContent ?? '';
  return line.replace(/^Time left /, '');
}

describe('ContributionSheet countdown matches the header (ACT-SG4-2)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW_ISO));
    vi.mocked(listMine).mockReset();
    vi.mocked(listMine).mockResolvedValue([]);
    vi.mocked(submitContribution).mockReset();
    // Round fixture with the backend status and RFC 3339 ends_at, overridden for this scenario.
    const round = { ...roundFixture, status: 'OPEN' as const, ends_at: ROUND_ENDS_AT };
    useUiStore.setState({ round, roundLoading: false, roundError: undefined });
  });

  afterEach(() => {
    cleanup();
    useUiStore.setState({ round: undefined });
    vi.useRealTimers();
  });

  it('sheet time left equals the header countdown for the same round', async () => {
    expect(useUiStore.getState().round?.ends_at).toBe(ROUND_ENDS_AT);

    // Given the header and the sheet are both shown for the same round
    const header = render(<HeaderOverlay />);
    render(<ContributionSheet open onClose={vi.fn()} roundId={roundFixture.id} />);

    // Then at 0 seconds the sheet time is not empty and equals the header countdown
    const headerTime = headerTimeText(header.container);
    const sheetTime = sheetTimeText();
    expect(headerTime).not.toBe('');
    expect(sheetTime).not.toBe('');
    expect(sheetTime).toBe(headerTime);

    // When 65 seconds pass on the shared clock
    await vi.advanceTimersByTimeAsync(65_000);

    // Then the sheet time still equals the header countdown
    expect(sheetTimeText()).toBe(headerTimeText(header.container));
  });
});
