// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listMine } from '../src/api/client';
import { ContributionSheet } from '../src/components/ContributionSheet';
import { useUiStore } from '../src/store/uiStore';
import { contributionFixture, roundFixture } from './fixtures/api';

// Keep the real exports (constants, types); replace only the network call.
vi.mock('../src/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/api/client')>()),
  submitContribution: vi.fn(),
  listMine: vi.fn(),
}));

const listMineMock = vi.mocked(listMine);

const HISTORY_LOADING = 'Loading your suggestions…';

// Two entries built from the backend-shaped contribution fixture, with distinct prompts and timestamps.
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

describe('contribution history list', () => {
  beforeEach(() => {
    listMineMock.mockReset();
    listMineMock.mockResolvedValue([fx1, fx2]);
    // The sheet reads its round id from the store, so a round must be set for the history request.
    useUiStore.setState({ modal: 'contribution', round: roundFixture });
  });

  afterEach(() => {
    cleanup();
    useUiStore.setState({ modal: null });
  });

  it('shows each prompt and its created_at once the history list settles', async () => {
    render(<ContributionSheet open onClose={vi.fn()} roundId="round-1" />);

    await waitFor(() => expect(screen.queryByText(HISTORY_LOADING)).toBeNull());

    expect(screen.getByText(fx1.prompt)).toBeTruthy();
    expect(screen.getByText(fx2.prompt)).toBeTruthy();
    expect(screen.getByText(fx1.created_at)).toBeTruthy();
    expect(screen.getByText(fx2.created_at)).toBeTruthy();
  });

  it('shows no loading text once the list has loaded', async () => {
    render(<ContributionSheet open onClose={vi.fn()} roundId="round-1" />);

    await screen.findByText(fx1.prompt);

    expect(screen.queryByText(HISTORY_LOADING)).toBeNull();
    expect(screen.queryByTestId('contribution-history-loading')).toBeNull();
  });
});
