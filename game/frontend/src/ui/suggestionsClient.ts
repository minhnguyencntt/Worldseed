import type { SuggestionAction } from './SuggestionDialog';

/** Ideas shown in the dialog for one object. */
export const RECENT_LIMIT = 5;

const SUGGESTIONS_URL = '/api/suggestions';

/**
 * The dialog's actions mapped to the API's action list (the server accepts only open, look, take,
 * use and talk).
 */
const API_ACTION: Record<SuggestionAction, string> = {
  inspect: 'look',
  search: 'open',
  loot: 'take',
};

export interface PostSuggestionInput {
  roomId: string;
  objectId: string;
  action: SuggestionAction;
  prompt: string;
}

/** Stores one idea through the API. Rejects when the server refuses it or the network fails. */
export async function postSuggestion(input: PostSuggestionInput): Promise<void> {
  const res = await fetch(SUGGESTIONS_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      roomId: input.roomId,
      objectId: input.objectId,
      action: API_ACTION[input.action],
      prompt: input.prompt,
    }),
  });
  if (!res.ok) throw new Error(`suggestion not saved (${res.status})`);
}

/**
 * The latest ideas for one object, newest first. Resolves to an empty list when listing fails,
 * so the dialog still opens.
 */
export async function listRecentSuggestions(roomId: string, objectId: string): Promise<string[]> {
  try {
    const params = new URLSearchParams({ roomId, objectId });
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
