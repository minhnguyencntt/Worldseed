// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listRecentSuggestions, postSuggestion } from './suggestionsClient';
import { createRoomLayout } from './RoomLayout';
import { boysRoom } from '../room/rooms/boysRoom';
import { createDefaultState } from '../room/gameState';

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
const flush = async () => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
};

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
  it('POSTs the idea as JSON to /api/suggestions', async () => {
    await postSuggestion({ roomId: 'boys-room', objectId: 'bookshelf', action: 'search', prompt: 'hide a key' });
    expect(posts()).toHaveLength(1);
    const [url, init] = posts()[0];
    expect(String(url)).toContain('/api/suggestions');
    expect(init.headers['content-type'] ?? init.headers['Content-Type']).toContain('application/json');
    const body = postBody();
    expect(body).toMatchObject({ roomId: 'boys-room', objectId: 'bookshelf', prompt: 'hide a key' });
    expect(body.action).toBe('search');
  });

  it.each(['inspect', 'search', 'loot'] as const)('sends the %s action as chosen', async (action) => {
    await postSuggestion({ roomId: 'boys-room', objectId: 'bookshelf', action, prompt: 'x' });
    expect(postBody().action).toBe(action);
  });

  it('rejects when the server refuses the idea or the network fails', async () => {
    postStatus = 400;
    await expect(
      postSuggestion({ roomId: 'r', objectId: 'o', action: 'search', prompt: 'x' }),
    ).rejects.toBeDefined();
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    await expect(
      postSuggestion({ roomId: 'r', objectId: 'o', action: 'search', prompt: 'x' }),
    ).rejects.toBeDefined();
  });

  it('lists recent ideas for a room and object, newest first and at most a few', async () => {
    stored = Array.from({ length: 12 }, (_, i) => ({ prompt: `idea ${i}` }));
    const ideas = await listRecentSuggestions('boys-room', 'bookshelf');
    const [url] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('roomId=boys-room');
    expect(String(url)).toContain('objectId=bookshelf');
    expect(ideas[0]).toBe('idea 0');
    expect(ideas.length).toBeGreaterThan(0);
    expect(ideas.length).toBeLessThanOrEqual(5);
  });

  it('resolves to an empty list when listing fails', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    expect(await listRecentSuggestions('r', 'o')).toEqual([]);
  });
});

describe('WHAT NEXT? wiring', () => {
  function mount() {
    const layout = createRoomLayout({
      title: 't',
      subtitle: 's',
      dialogue: 'HELLO',
      room: boysRoom,
      state: createDefaultState(),
    });
    document.body.appendChild(layout.root);
    return layout;
  }
  const button = (label: string) =>
    [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === label) as HTMLButtonElement;
  const dialog = () => document.querySelector('[data-suggestion-dialog]');
  const dialogueText = (layout: ReturnType<typeof mount>) =>
    (layout.root.querySelector('[data-region="dialogue"]')?.textContent ?? '').replace(/\s+/g, ' ').toUpperCase();

  async function sendIdea(layout: ReturnType<typeof mount>, idea: string) {
    layout.actions!.open('bookshelf');
    button('WHAT NEXT?').click();
    await flush();
    button('SEARCH').click();
    const ta = document.querySelector('textarea')!;
    ta.value = idea;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    button('SEND').click();
    await flush();
  }

  it('opens the dialog for the opened object', async () => {
    const layout = mount();
    layout.actions!.open('bookshelf');
    button('WHAT NEXT?').click();
    await flush();
    expect(dialog()).not.toBeNull();
    expect(dialog()!.textContent).toContain('Bookshelf');
    layout.destroy();
  });

  it('SEND POSTs the idea, closes the dialog and the dialogue says it was saved', async () => {
    const layout = mount();
    await sendIdea(layout, 'a secret door behind it');
    expect(posts()).toHaveLength(1);
    expect(postBody()).toMatchObject({ objectId: 'bookshelf', action: 'search', prompt: 'a secret door behind it' });
    expect(postBody().roomId).toBe(boysRoom.id);
    expect(dialog()).toBeNull();
    const text = dialogueText(layout);
    expect(text).toContain('BOOKSHELF');
    expect(text).toContain('SAVED');
    layout.destroy();
  });

  it('lists the last ideas when WHAT NEXT? is opened again on that object', async () => {
    const layout = mount();
    await sendIdea(layout, 'a secret door behind it');
    layout.actions!.open('bookshelf');
    button('WHAT NEXT?').click();
    await flush();
    expect(dialog()!.textContent).toContain('a secret door behind it');
    layout.destroy();
  });

  it('keeps the dialog open with an error when the POST fails and does not say saved', async () => {
    postStatus = 500;
    const layout = mount();
    await sendIdea(layout, 'will fail');
    expect(dialog()).not.toBeNull();
    expect(dialog()!.querySelector('[role="alert"]')!.textContent!.trim()).not.toBe('');
    expect(dialogueText(layout)).not.toContain('SAVED');
    layout.destroy();
  });
});
