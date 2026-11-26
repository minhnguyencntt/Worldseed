import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, getCurrentRound } from '../src/api/client';
import { roundFixture } from './fixtures/api';

// Given fetch is stubbed (no server runs), getCurrentRound must parse a 200 round,
// return null on a 404, and request the exact current-round URL for the world.
describe('getCurrentRound resolves the round or null', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns the parsed round for a 200 response and requests the exact current-round URL', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify(roundFixture), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const round = await getCurrentRound();

    expect(round).toEqual(roundFixture);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/worlds/the-boys-room/round/current');
  });

  it('resolves null for a 404 response', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 404 }));

    await expect(getCurrentRound()).resolves.toBeNull();
  });
});

// Given fetch is stubbed, when getCurrentRound receives a non-404 failure, it must reject
// with an ApiError whose status field equals the HTTP status of that failure.
describe('getCurrentRound throws ApiError carrying the status', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([500, 403])('throws ApiError carrying the status for %i', async (status) => {
    fetchMock.mockResolvedValue(new Response(null, { status }));

    await expect(getCurrentRound()).rejects.toBeInstanceOf(ApiError);
    await expect(getCurrentRound()).rejects.toMatchObject({ status });
  });
});
