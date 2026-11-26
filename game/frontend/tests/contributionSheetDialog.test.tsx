// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContributionSheet } from '../src/components/ContributionSheet';
import { listMine, submitContribution } from '../src/api/client';
import { useUiStore } from '../src/store/uiStore';
import { roundFixture } from './fixtures/api';

// Keep the real constants (MAX_PROMPT_LENGTH, MAX_PER_PLAYER, ...) that the sheet imports from the client,
// and replace only the network calls with mocks that resolve with empty results.
vi.mock('../src/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/api/client')>()),
  submitContribution: vi.fn(),
  listMine: vi.fn().mockResolvedValue([]),
}));

describe('ContributionSheet root classes (REQ-SG4.5-1)', () => {
  beforeEach(() => {
    // tests/setup.ts calls vi.restoreAllMocks() after each test, which clears the factory's resolved value,
    // so the empty history response and the store state are set again for every test.
    vi.mocked(listMine).mockResolvedValue([]);
    vi.mocked(submitContribution).mockReset();
    useUiStore.setState({ modal: 'contribution', round: roundFixture });
  });

  afterEach(() => {
    cleanup();
    useUiStore.setState({ modal: null, round: undefined });
  });

  function renderSheetRoot(): string[] {
    render(<ContributionSheet open onClose={vi.fn()} roundId="round-1" />);
    const root = screen.getByRole('dialog');
    return (root.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);
  }

  it('desktop: sheet root carries the sm centring classes', () => {
    const classes = renderSheetRoot();

    // From the sm breakpoint (640px) up the sheet is centred in the viewport as a dialog.
    expect(classes).toEqual(expect.arrayContaining(['sm:top-1/2', 'sm:left-1/2', 'sm:-translate-x-1/2', 'sm:-translate-y-1/2']));
  });

  it('phone: sheet root stays bottom-anchored and full width below sm', () => {
    const classes = renderSheetRoot();

    // Below 640px the sheet is anchored to the bottom edge across the full width.
    expect(classes).toEqual(expect.arrayContaining(['bottom-0', 'inset-x-0']));
    // sm:left-1/2 is a responsive variant that only applies at 640px and up, so it can sit in the same
    // class list. What matters below sm is that no base (unprefixed) centring class is applied.
    expect(classes).not.toContain('left-1/2');
    expect(classes).not.toContain('top-1/2');
    expect(classes).not.toContain('-translate-x-1/2');
    expect(classes).not.toContain('-translate-y-1/2');
  });
});
