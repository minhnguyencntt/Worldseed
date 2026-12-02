// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listRecentSuggestions, postSuggestion } from './suggestionsClient';

interface Row {
  prompt: string;
}
let stored: Row[];
let postStatus: number;
let fetchMock: ReturnType<typeof vi.fn>;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const posts = () => fetchMock.mock.calls.filter(([, init]) => (init?.method ?? 'GET') === 'POST');
const postBody = () => JSON.parse(posts()[0][1].body as string);

beforeEach(() => {
  stored = [];
  postStatus = 201;
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      if (postStatus >= 400) return json(postStatus, { error: 'nope' });
      const body = JSON.parse(init.body as string);
      stored.unshift({ prompt: body.prompt });
      return json(201, { id: 1, ...body });
    }
    return json(200, stored);
  });
  vi.stubGlobal('fetch', fetchMock);
  document.body.replaceChildren();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('suggestionsClient', () => {
  it('POSTs the idea with screen, room, object and action as JSON to /api/suggestions', async () => {
    await postSuggestion({
      screen: 'room',
      roomId: 'boys-room',
      objectId: 'bookshelf',
      action: 'SEARCH',
      prompt: 'hide a key',
    });
    expect(posts()).toHaveLength(1);
    const [url, init] = posts()[0];
    expect(String(url)).toContain('/api/suggestions');
    expect(init.headers['content-type'] ?? init.headers['Content-Type']).toContain('application/json');
    expect(postBody()).toMatchObject({
      screen: 'room',
      roomId: 'boys-room',
      objectId: 'bookshelf',
      action: 'SEARCH',
      prompt: 'hide a key',
    });
  });

  it.each(['INSPECT', 'SEARCH', 'LOOT', 'ANYTHING'] as const)('sends the %s action as chosen', async (action) => {
    await postSuggestion({ screen: 'room', roomId: 'boys-room', objectId: '', action, prompt: 'x' });
    expect(postBody().action).toBe(action);
    expect(postBody().objectId).toBe('');
  });

  it('rejects when the server refuses the idea or the network fails', async () => {
    const input = { screen: 'room', roomId: 'r', objectId: 'o', action: 'SEARCH', prompt: 'x' } as const;
    postStatus = 400;
    await expect(postSuggestion(input)).rejects.toBeDefined();
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    await expect(postSuggestion(input)).rejects.toBeDefined();
  });

  it('lists recent ideas for a screen and object, newest first and at most a few', async () => {
    stored = Array.from({ length: 12 }, (_, i) => ({ prompt: `idea ${i}` }));
    const ideas = await listRecentSuggestions({ screen: 'room', roomId: 'boys-room', objectId: 'bookshelf' });
    const [url] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('screen=room');
    expect(String(url)).toContain('objectId=bookshelf');
    expect(ideas[0]).toBe('idea 0');
    expect(ideas.length).toBeGreaterThan(0);
    expect(ideas.length).toBeLessThanOrEqual(5);
  });

  it('resolves to an empty list when listing fails', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    expect(await listRecentSuggestions({ screen: 'room', roomId: 'r', objectId: 'o' })).toEqual([]);
  });
});

