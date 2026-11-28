// Object actions that have their own sound. Each plays its own id once per run; nothing plays while muted.
const ACTION_SOUND_IDS = ['inspect', 'push', 'search', 'leave'] as const;
export type ActionSoundId = (typeof ACTION_SOUND_IDS)[number];

function isActionSoundId(id: string): id is ActionSoundId {
  return (ACTION_SOUND_IDS as readonly string[]).includes(id);
}

export function playActionSound(id: string, play: (id: ActionSoundId) => void, enabled: boolean): void {
  if (!enabled) return;
  if (isActionSoundId(id)) play(id);
}
