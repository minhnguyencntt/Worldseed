import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, getCurrentRound } from '../src/api/client';
import { describeRoundError } from '../src/lib/roundError';
import { useUiStore } from '../src/store/uiStore';

vi.mock('../src/api/client', async (importOriginal) => ({ ...(await importOriginal<typeof import('../src/api/client')>()), getCurrentRound: vi.fn() }));

// REQ-SG2.2-2: loadRound sets roundError from describeRoundError on non-404 failure.
describe('uiStore loadRound sets roundError on non-404 failure', () => {
  beforeEach(() => {
    useUiStore.setState(useUiStore.getInitialState(), true);
    vi.mocked(getCurrentRound).mockReset();
  });

  afterEach(() => {
    useUiStore.setState(useUiStore.getInitialState(), true);
  });

  it('Given the round request fails with a 500 ApiError, when loadRound settles, then roundError equals describeRoundError of that error', async () => {
    // Given the server answers with a non-404 server error
    const err = new ApiError(500, 'server');
    vi.mocked(getCurrentRound).mockRejectedValue(err);

    // When the store loads the round and the call settles
    await useUiStore.getState().loadRound().catch(() => {});

    // Then roundError is the human-readable description of that error
    expect(useUiStore.getState().roundError).toBe(describeRoundError(err));
  });

  it('Given the round request fails with a network Error, when loadRound settles, then roundError equals describeRoundError of that error', async () => {
    // Given the request fails at the network level
    const err = new Error('network down');
    vi.mocked(getCurrentRound).mockRejectedValue(err);

    // When the store loads the round and the call settles
    await useUiStore.getState().loadRound().catch(() => {});

    // Then roundError is the human-readable description of that error
    expect(useUiStore.getState().roundError).toBe(describeRoundError(err));
  });
});
