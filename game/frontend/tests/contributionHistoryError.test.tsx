// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, listMine } from '../src/api/client';
import { ContributionSheet } from '../src/components/ContributionSheet';
import { useUiStore } from '../src/store/uiStore';
import { contributionFixture, roundFixture } from './fixtures/api';

vi.mock('../src/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/api/client')>();
  return {
    ...actual,
    submitContribution: vi.fn(),
    listMine: vi.fn(),
  };
});

const listMineMock = vi.mocked(listMine);

const HISTORY_ERROR = 'Could not load your suggestions';
const RETRY_LABEL = 'Retry';
const ROUND_ID = 'ROUND-0000001';

function openSheetForRound() {
  useUiStore.setState({ round: { ...roundFixture, id: ROUND_ID }, modal: 'contribution' });
  return render(<ContributionSheet open onClose={vi.fn()} roundId={ROUND_ID} />);
}

describe('Contribution history error state (ACT-SG5.2-1 / REQ-SG5.2-1)', () => {
  beforeEach(() => {
    listMineMock.mockReset();
    listMineMock.mockRejectedValue(new ApiError(500, 'boom'));
  });

  afterEach(() => {
    cleanup();
    useUiStore.setState({ round: undefined, modal: null });
  });

  it('error state shows HISTORY_ERROR and an enabled Retry button', async () => {
    // Given: listMine rejects with a 500 for the open round.
    // When: the sheet renders.
    openSheetForRound();

    // Then: the error text is shown and the Retry button is enabled.
    expect(await screen.findByText(HISTORY_ERROR)).toBeTruthy();
    expect((screen.getByRole('button', { name: RETRY_LABEL }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('error state renders no prompt list', async () => {
    // Given: listMine rejects with a 500 for the open round.
    // When: the sheet renders and the error text appears.
    openSheetForRound();
    expect(await screen.findByText(HISTORY_ERROR)).toBeTruthy();

    // Then: no list and no contribution prompt from the fixture are rendered.
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.queryByText(contributionFixture.prompt)).toBeNull();
  });
});
