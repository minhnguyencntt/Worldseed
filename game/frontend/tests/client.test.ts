import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// client.ts reads VITE_API_BASE_URL once, when the module loads, so every test
// stubs the env first and then imports a fresh copy of the module.
async function loadClient() {
  vi.resetModules();
  return import('../src/api/client');
}

describe('API client env values and defaults (UNIT-692, REQ-337 criterion 2)', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn(async () => new Response(JSON.stringify([]), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('env value is used for the request URL: builds the request URL from the stubbed VITE_API_BASE_URL', async () => {
    // Given VITE_API_BASE_URL is stubbed to a host
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test');
    const client = await loadClient();

    // When a player request is sent through the client
    await client.listMine('round-1');

    // Then fetch is called with a URL built from the stubbed value
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url.startsWith('https://api.example.test/api/v1/player/me/contributions')).toBe(true);
  });

  it('default applies when env key is unset: uses the empty default base URL', async () => {
    // Given VITE_API_BASE_URL is not set
    vi.unstubAllEnvs();
    const client = await loadClient();

    // When a player request is sent through the client
    await client.listMine('round-1');

    // Then fetch is called with the default base (the relative API path)
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url.startsWith('/api/v1/player/me/contributions')).toBe(true);
  });
});

describe('API client env (UNIT-694, REQ-338 criterion 2)', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn(async () => new Response(JSON.stringify([]), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('stubbed VITE_ values are used when the client is imported fresh: request URL uses the stubbed VITE_API_BASE_URL', async () => {
    // Given every VITE_ key client.ts reads (VITE_API_BASE_URL) is stubbed via vi.stubEnv
    vi.stubEnv('VITE_API_BASE_URL', 'https://stubbed-api.example.test');

    // When the client module is imported fresh and a player request is sent
    const client = await loadClient();
    await client.listMine('round-1');

    // Then the stubbed value is used as the base of the request URL
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      'https://stubbed-api.example.test/api/v1/player/me/contributions?round_id=round-1',
    );
  });

  it('defaults defined in client.ts are used when VITE_ values are unset: request URL is the relative API path', async () => {
    // Given the VITE_ values are unset (all stubs removed)
    vi.unstubAllEnvs();

    // When the client module is imported fresh and a player request is sent
    const client = await loadClient();
    await client.listMine('round-1');

    // Then the default base from client.ts ('' ) is used, giving the relative API path
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      '/api/v1/player/me/contributions?round_id=round-1',
    );
  });
});

describe('API client reads typed env values and defaults (UNIT-696, REQ-339)', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn(async () => new Response(JSON.stringify([]), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('env value: uses the VITE_API_BASE_URL value stubbed with vi.stubEnv as the request URL base', async () => {
    // Given VITE_API_BASE_URL is stubbed with a custom value
    vi.stubEnv('VITE_API_BASE_URL', 'https://env-value.example.test');

    // When the client is imported fresh and a player request is sent
    const client = await loadClient();
    await client.listMine('round-1');

    // Then fetch is called with a URL starting with the stubbed value
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url.startsWith('https://env-value.example.test')).toBe(true);
  });

  it('default: falls back to the client default base (relative API path) when VITE_API_BASE_URL is unstubbed', async () => {
    // Given VITE_API_BASE_URL is unset (all env stubs removed)
    vi.unstubAllEnvs();

    // When the client is imported fresh and a player request is sent
    const client = await loadClient();
    await client.listMine('round-1');

    // Then fetch is called with a URL starting with the client's default base
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url.startsWith('/api/v1/player/me/contributions')).toBe(true);
  });
});
