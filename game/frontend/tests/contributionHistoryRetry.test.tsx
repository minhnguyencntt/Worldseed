// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
const HISTORY_LOADING = 'Loading your suggestions…';

describe('history retry', () => {
  beforeEach(() => {
    listMineMock.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('Retry reloads and recovers', async () => {
    listMineMock.mockRejectedValueOnce(new Error('network down'));
    listMineMock.mockResolvedValueOnce([contributionFixture]);

    render(<ContributionSheet open onClose={vi.fn()} roundId="round-1" />);

    expect(await screen.findByRole('alert')).toHaveTextContent(HISTORY_ERROR);

    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => {
      expect(listMineMock).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByText(contributionFixture.prompt)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('no Retry when ready', async () => {
    listMineMock.mockResolvedValueOnce([]);

    render(<ContributionSheet open onClose={vi.fn()} roundId="round-1" />);

    await waitFor(() => {
      expect(listMineMock).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(screen.queryByText(HISTORY_LOADING)).toBeNull();
    });
    expect(screen.queryByText(HISTORY_ERROR)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('error shows the error test id and Retry, and Retry returns to loading', async () => {
    listMineMock.mockRejectedValueOnce(new Error('network down'));
    // Second request never settles so the sheet stays in the loading state.
    listMineMock.mockReturnValueOnce(new Promise<never>(() => {}));

    render(<ContributionSheet open onClose={vi.fn()} roundId="round-1" />);

    expect(await screen.findByTestId('contribution-history-error')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByTestId('contribution-history-loading')).toBeInTheDocument();
    expect(listMineMock).toHaveBeenCalledTimes(2);
  });
});

const RETRY_LABEL = 'Retry';
const ROUND_ID = 'ROUND-0000001';

function openSheetForRound() {
  useUiStore.setState({ round: { ...roundFixture, id: ROUND_ID }, modal: 'contribution' });
  return render(<ContributionSheet open onClose={vi.fn()} roundId={ROUND_ID} />);
}

describe('Retry reloads once and settles (ACT-SG5.2-2 / REQ-SG5.2-2)', () => {
  beforeEach(() => {
    listMineMock.mockReset();
  });

  afterEach(() => {
    cleanup();
    useUiStore.setState({ round: undefined, modal: null });
  });

  it('retry_reloads_once_and_settles: the error state is shown before Retry is clicked', async () => {
    // Given: the first load rejects, the retry never settles, and a later load would resolve.
    listMineMock.mockRejectedValueOnce(new ApiError(500, 'boom'));
    listMineMock.mockReturnValueOnce(new Promise(() => {}));
    listMineMock.mockResolvedValueOnce([contributionFixture]);

    openSheetForRound();

    // Then: the error text and the Retry button are visible before any click.
    expect(await screen.findByText(HISTORY_ERROR)).toBeTruthy();
    expect(screen.getByRole('button', { name: RETRY_LABEL })).toBeTruthy();
  });

  it('Retry calls listMine again with the same round id', async () => {
    listMineMock.mockRejectedValueOnce(new ApiError(500, 'boom'));
    listMineMock.mockReturnValueOnce(new Promise(() => {}));

    openSheetForRound();
    expect(await screen.findByText(HISTORY_ERROR)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: RETRY_LABEL }));

    await waitFor(() => expect(listMineMock).toHaveBeenCalledTimes(2));
    expect(listMineMock).toHaveBeenNthCalledWith(1, ROUND_ID);
    expect(listMineMock).toHaveBeenLastCalledWith(ROUND_ID);
  });

  it('Retry moves the hook back to loading', async () => {
    listMineMock.mockRejectedValueOnce(new ApiError(500, 'boom'));
    listMineMock.mockReturnValueOnce(new Promise(() => {}));

    openSheetForRound();
    expect(await screen.findByText(HISTORY_ERROR)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: RETRY_LABEL }));

    // Checked synchronously after the click, before the second promise is awaited.
    expect(screen.getByText(HISTORY_LOADING)).toBeTruthy();
    expect(screen.queryByText(HISTORY_ERROR)).toBeNull();
  });

  it('a settled retry shows the list and never loading', async () => {
    listMineMock.mockRejectedValueOnce(new ApiError(500, 'boom'));
    listMineMock.mockResolvedValueOnce([contributionFixture]);

    openSheetForRound();
    expect(await screen.findByText(HISTORY_ERROR)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: RETRY_LABEL }));

    expect(await screen.findByText(contributionFixture.prompt)).toBeTruthy();
    expect(screen.queryByText(HISTORY_LOADING)).toBeNull();
  });
});
