// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, listMine } from '../src/api/client';
import { ContributionSheet } from '../src/components/ContributionSheet';
import {
  HISTORY_EMPTY,
  HISTORY_ERROR,
  HISTORY_LOADING,
  RETRY_LABEL,
} from '../src/components/contribution/messages';
import { useUiStore } from '../src/store/uiStore';
import { contributionFixture, roundFixture } from './fixtures/api';

// Keep the real exports (constants, types, ApiError); replace only the network calls.
vi.mock('../src/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/api/client')>()),
  submitContribution: vi.fn(),
  listMine: vi.fn(),
}));

const listMineMock = vi.mocked(listMine);

// Two contributions shaped like the GET /api/v1/player/me/contributions response (contributionJSON).
const fx1 = {
  ...contributionFixture,
  id: 'contrib-1',
  prompt: 'Look behind the shelf',
  created_at: '2026-11-23T10:00:00Z',
};
const fx2 = {
  ...contributionFixture,
  id: 'contrib-2',
  prompt: 'Ask the cook what is in the soup',
  created_at: '2026-11-24T18:30:00Z',
};

describe('ContributionSheet history', () => {
  beforeEach(() => {
    listMineMock.mockReset();
    // The sheet reads its round from the store; the history request needs a round id.
    useUiStore.setState({ modal: 'contribution', round: roundFixture });
  });

  afterEach(() => {
    cleanup();
    useUiStore.setState({ modal: null });
  });

  it('shows HISTORY_ERROR and a Retry button, and Retry requests the list again', async () => {
    listMineMock.mockRejectedValueOnce(new ApiError(500, '500 Internal Server Error'));
    listMineMock.mockResolvedValueOnce([contributionFixture]);

    render(<ContributionSheet open onClose={vi.fn()} roundId="round-1" />);

    await waitFor(() => expect(screen.getByText(HISTORY_ERROR)).toBeTruthy());
    const retry = screen.getByRole('button', { name: RETRY_LABEL });

    fireEvent.click(retry);

    await waitFor(() => expect(listMineMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByText(HISTORY_LOADING)).toBeNull());
    expect(screen.getByText(contributionFixture.prompt)).toBeTruthy();
    expect(screen.queryByText(HISTORY_ERROR)).toBeNull();
  });

  it('shows HISTORY_EMPTY and no rows', async () => {
    listMineMock.mockResolvedValue([]);

    render(<ContributionSheet open onClose={vi.fn()} roundId="round-1" />);

    await waitFor(() => expect(screen.getByText(HISTORY_EMPTY)).toBeTruthy());
    expect(screen.queryByText(HISTORY_LOADING)).toBeNull();
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  });

  it('shows each prompt and its created_at', async () => {
    listMineMock.mockResolvedValue([fx1, fx2]);

    render(<ContributionSheet open onClose={vi.fn()} roundId="round-1" />);

    await waitFor(() => expect(screen.queryByText(HISTORY_LOADING)).toBeNull());

    expect(screen.getByText(fx1.prompt)).toBeTruthy();
    expect(screen.getByText(fx2.prompt)).toBeTruthy();
    expect(screen.getByText(fx1.created_at)).toBeTruthy();
    expect(screen.getByText(fx2.created_at)).toBeTruthy();
  });
});
