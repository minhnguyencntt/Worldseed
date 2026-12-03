import type { SuggestionScreen, SuggestionTargetAction } from './suggestionTarget';

/** Ideas shown in the dialog for one object. */
export const RECENT_LIMIT = 5;

/**
 * The suggestions API. The dev server serves it at /api/suggestions; the GitHub Pages build points
 * VITE_SUGGESTIONS_URL at the Cloudflare Worker (worker/).
 */
const SUGGESTIONS_URL: string = import.meta.env.VITE_SUGGESTIONS_URL || '/api/suggestions';

/** Which screen, room and object an idea is about. objectId is empty for anything here. */
export interface SuggestionTargetRef {
  screen: SuggestionScreen;
  roomId: string;
  objectId: string;
}

export interface PostSuggestionInput extends SuggestionTargetRef {
  action: SuggestionTargetAction;
  prompt: string;
}

/** Stores one idea through the API. Rejects when the server refuses it or the network fails. */
export async function postSuggestion(input: PostSuggestionInput): Promise<void> {
  const res = await fetch(SUGGESTIONS_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      screen: input.screen,
      roomId: input.roomId,
      objectId: input.objectId,
      action: input.action,
      prompt: input.prompt,
    }),
  });
  if (!res.ok) throw new Error(`suggestion not saved (${res.status})`);
}

/**
 * The latest ideas for one screen and object, newest first. Resolves to an empty list when listing
 * fails, so the dialog still opens.
 */
export async function listRecentSuggestions(target: SuggestionTargetRef): Promise<string[]> {
  try {
    const params = new URLSearchParams({
      screen: target.screen,
      roomId: target.roomId,
      objectId: target.objectId,
    });
    const res = await fetch(`${SUGGESTIONS_URL}?${params.toString()}`);
    if (!res.ok) return [];
    const rows = (await res.json()) as Array<{ prompt?: unknown }>;
    return rows
      .map((row) => row.prompt)
      .filter((p): p is string => typeof p === 'string')
      .slice(0, RECENT_LIMIT);
  } catch {
    return [];
  }
}
