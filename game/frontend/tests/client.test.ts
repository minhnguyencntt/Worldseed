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
