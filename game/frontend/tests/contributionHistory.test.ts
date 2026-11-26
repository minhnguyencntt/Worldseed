// @vitest-environment jsdom
import { createElement, StrictMode, type ReactNode } from 'react';
import { renderHook, waitFor, act, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, listMine } from '../src/api/client';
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

const ROUND_A = 'ROUND-0000001';
const ROUND_B = 'ROUND-0000002';

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

function strictWrapper({ children }: { children: ReactNode }) {
  return createElement(StrictMode, null, children);
}

describe('useContributionHistory states', () => {
  beforeEach(() => {
    listMineMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('calls listMine once for a round id and not again on re-render', async () => {
    listMineMock.mockResolvedValue([]);

    const { rerender, result } = renderHook(
      ({ id }: { id: string }) => useContributionHistory(true, id),
      { initialProps: { id: ROUND_A } },
    );
    rerender({ id: ROUND_A });

    expect(listMineMock).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(result.current.historyStatus).toBe('ready'));
  });

  it('calls listMine again with the new id when the round id changes', async () => {
    listMineMock.mockResolvedValue([]);

    const { rerender, result } = renderHook(
      ({ id }: { id: string }) => useContributionHistory(true, id),
      { initialProps: { id: ROUND_A } },
    );
    rerender({ id: ROUND_B });

    expect(listMineMock).toHaveBeenCalledTimes(2);
    expect(listMineMock.mock.calls[1][0]).toBe(ROUND_B);
    await waitFor(() => expect(result.current.historyStatus).toBe('ready'));
  });

  it('calls listMine once for a round id under React StrictMode', async () => {
    listMineMock.mockResolvedValue([]);

    const { result } = renderHook(() => useContributionHistory(true, ROUND_A), {
      wrapper: strictWrapper,
    });

    expect(listMineMock).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(result.current.historyStatus).toBe('ready'));
    expect(listMineMock).toHaveBeenCalledTimes(1);
  });

  it('ignores a late listMine result for a superseded round id', async () => {
    const requestA = deferred<typeof contributionFixture[]>();
    const requestB = deferred<typeof contributionFixture[]>();
    listMineMock.mockReturnValueOnce(requestA.promise);
    listMineMock.mockReturnValueOnce(requestB.promise);

    const { rerender, result } = renderHook(
      ({ id }: { id: string }) => useContributionHistory(true, id),
      { initialProps: { id: ROUND_A } },
    );
    rerender({ id: ROUND_B });

    await act(async () => {
      requestB.resolve([contributionFixture]);
      await requestB.promise;
    });
    await waitFor(() => expect(result.current.historyStatus).toBe('ready'));

    await act(async () => {
      requestA.resolve([]);
      await requestA.promise;
    });

    expect(result.current.historyStatus).toBe('ready');
    expect(result.current.entries).toHaveLength(1);
    expect(result.current.entries[0]).toMatchObject({ prompt: contributionFixture.prompt });
  });
});

// REQ-SG5.1-1 · The history hook moves through loading, list, empty and error for one round id.
describe('useContributionHistory states', () => {
  beforeEach(() => {
    listMineMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('Given listMine resolves one contribution, When loaded, Then status goes loading then list with one entry', async () => {
    listMineMock.mockResolvedValue([contributionFixture]);

    const { result } = renderHook(() => useContributionHistory(true, ROUND_A));

    expect(result.current.historyStatus).toBe('loading');
    await waitFor(() => expect(result.current.historyStatus).toBe('list'));
    expect(result.current.entries).toHaveLength(1);
  });

  it('Given listMine resolves an empty array, When loaded, Then status is empty and entries is []', async () => {
    listMineMock.mockResolvedValue([]);

    const { result } = renderHook(() => useContributionHistory(true, ROUND_A));

    await waitFor(() => expect(result.current.historyStatus).toBe('empty'));
    expect(result.current.entries).toEqual([]);
  });

  it('Given listMine rejects, When loaded, Then status is error and entries is []', async () => {
    listMineMock.mockRejectedValue(new Error('boom'));

    const { result } = renderHook(() => useContributionHistory(true, ROUND_A));

    await waitFor(() => expect(result.current.historyStatus).toBe('error'));
    expect(result.current.entries).toEqual([]);
  });

  it('Given a null round id, When rendered, Then status is empty and listMine is not called', async () => {
    const { result } = renderHook(() => useContributionHistory(true, ''));

    await waitFor(() => expect(result.current.historyStatus).toBe('empty'));
    expect(listMineMock).not.toHaveBeenCalled();
  });
});

// SG-5 history hook: once-per-round load, list, empty, a submit during a pending load, error and retry.
describe('useContributionHistory', () => {
  beforeEach(() => {
    listMineMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('calls listMine once per round id and not on re-render', async () => {
    listMineMock.mockResolvedValue([contributionFixture]);

    const { rerender, result } = renderHook(
      ({ id }: { id: string }) => useContributionHistory(true, id),
      { initialProps: { id: ROUND_A } },
    );
    rerender({ id: ROUND_A });
    rerender({ id: ROUND_A });

    await waitFor(() => expect(result.current.historyStatus).toBe('list'));
    expect(listMineMock).toHaveBeenCalledTimes(1);
    expect(listMineMock).toHaveBeenCalledWith(ROUND_A);
  });

  it('shows each prompt with its created_at', async () => {
    listMineMock.mockResolvedValue([contributionFixture]);

    const { result } = renderHook(() => useContributionHistory(true, ROUND_A));

    await waitFor(() => expect(result.current.historyStatus).toBe('list'));
    expect(result.current.entries[0]).toMatchObject({
      prompt: contributionFixture.prompt,
      created_at: contributionFixture.created_at,
    });
  });

  it('no sent prompt gives the empty status', async () => {
    listMineMock.mockResolvedValue([]);

    const { result } = renderHook(() => useContributionHistory(true, ROUND_A));

    await waitFor(() => expect(result.current.historyStatus).toBe('empty'));
    expect(result.current.entries).toEqual([]);
  });

  it('a submit completing while history is pending keeps the sent prompt visible after an empty response', async () => {
    const pending = deferred<typeof contributionFixture[]>();
    listMineMock.mockReturnValueOnce(pending.promise);

    const { result } = renderHook(() => useContributionHistory(true, ROUND_A));
    expect(result.current.historyStatus).toBe('loading');

    // The same state transitions the submit flow makes: add a sending row, then mark it sent.
    const key = 1;
    const prompt = 'Ask the cook what is in the soup';
    act(() => {
      result.current.setEntries((prev) => [...prev, { key, prompt, state: 'sending' }]);
    });
    act(() => {
      result.current.setEntries((prev) => prev.map((e) => (e.key === key ? { ...e, state: 'sent' } : e)));
    });

    await act(async () => {
      pending.resolve([]);
      await pending.promise;
    });

    await waitFor(() => expect(result.current.historyStatus).toBe('list'));
    expect(result.current.entries.map((e) => e.prompt)).toContain(prompt);
  });

  it('a failed request gives the error status and retry() requests again', async () => {
    listMineMock.mockRejectedValueOnce(new ApiError(500, '500 Internal Server Error'));
    const second = deferred<typeof contributionFixture[]>();
    listMineMock.mockReturnValueOnce(second.promise);

    const { result } = renderHook(() => useContributionHistory(true, ROUND_A));
    await waitFor(() => expect(result.current.historyStatus).toBe('error'));
    expect(listMineMock).toHaveBeenCalledTimes(1);

    act(() => {
      result.current.retry();
    });
    expect(listMineMock).toHaveBeenCalledTimes(2);
    expect(result.current.historyStatus).toBe('loading');

    await act(async () => {
      second.resolve([contributionFixture]);
      await second.promise;
    });

    await waitFor(() => expect(result.current.historyStatus).toBe('list'));
    expect(result.current.entries).toHaveLength(1);
  });
});
