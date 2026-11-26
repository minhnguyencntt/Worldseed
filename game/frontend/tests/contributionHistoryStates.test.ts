// @vitest-environment jsdom
import { renderHook, waitFor, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listMine } from '../src/api/client';
import { useContributionHistory } from '../src/components/contribution/useContributionHistory';
import { contributionFixture } from './fixtures/api';

// Only the network-facing API call is mocked; the hook and its state logic are real.
vi.mock('../src/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/api/client')>();
  return {
    ...actual,
    listMine: vi.fn(),
  };
});

const listMineMock = vi.mocked(listMine);
const ROUND_ID = 'ROUND-0000001';
const WAIT_OPTIONS = { timeout: 500 };

describe('useContributionHistory states', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('Given listMine resolves one contribution, When loaded, Then status goes loading then list with one entry', async () => {
    listMineMock.mockResolvedValue([contributionFixture]);

    const { result } = renderHook(() => useContributionHistory(true, ROUND_ID));

    expect(result.current.historyStatus).toBe('loading');
    await waitFor(() => expect(result.current.historyStatus).toBe('list'), WAIT_OPTIONS);
    expect(result.current.entries).toHaveLength(1);
  });

  it('Given listMine resolves an empty array, When loaded, Then status is empty and entries is []', async () => {
    listMineMock.mockResolvedValue([]);

    const { result } = renderHook(() => useContributionHistory(true, ROUND_ID));

    await waitFor(() => expect(result.current.historyStatus).toBe('empty'), WAIT_OPTIONS);
    expect(result.current.entries).toEqual([]);
  });

  it('Given listMine rejects, When loaded, Then status is error and entries is []', async () => {
    listMineMock.mockRejectedValue(new Error('boom'));

    const { result } = renderHook(() => useContributionHistory(true, ROUND_ID));

    await waitFor(() => expect(result.current.historyStatus).toBe('error'), WAIT_OPTIONS);
    expect(result.current.entries).toEqual([]);
  });

  it('Given a null round id, When rendered, Then status is empty and listMine is not called', async () => {
    const { result } = renderHook(() => useContributionHistory(true, ''));

    await waitFor(() => expect(result.current.historyStatus).toBe('empty'), WAIT_OPTIONS);
    expect(listMineMock).not.toHaveBeenCalled();
  });
});
