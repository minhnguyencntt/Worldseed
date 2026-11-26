import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getCurrentRound } from '../src/api/client';
import { useUiStore } from '../src/store/uiStore';
import { roundFixture } from './fixtures/api';

vi.mock('../src/api/client', async (importOriginal) => ({ ...(await importOriginal<typeof import('../src/api/client')>()), getCurrentRound: vi.fn() }));

// REQ-SG2.2-1: loadRound clears roundLoading on success and on failure.
describe('uiStore loadRound clears roundLoading', () => {
  beforeEach(() => {
    useUiStore.setState(useUiStore.getInitialState(), true);
    vi.mocked(getCurrentRound).mockReset();
  });

  afterEach(() => {
    useUiStore.setState(useUiStore.getInitialState(), true);
  });

  it('Given the round request succeeds, when loadRound settles after a successful load, then roundLoading is false', async () => {
    // Given the server returns the current round
    vi.mocked(getCurrentRound).mockResolvedValue(roundFixture);

    // When the store loads the round and the call settles
    await useUiStore.getState().loadRound();

    // Then roundLoading is cleared after a successful load
    expect(useUiStore.getState().roundLoading).toBe(false);
  });

  it('Given the round request fails, when loadRound settles after a failed load, then roundLoading is false', async () => {
    // Given the request rejects with a generic failure
    vi.mocked(getCurrentRound).mockRejectedValue(new Error('boom'));

    // When the store loads the round and the call settles
    await useUiStore.getState().loadRound().catch(() => {});

    // Then roundLoading is cleared after a failed load
    expect(useUiStore.getState().roundLoading).toBe(false);
  });
});
