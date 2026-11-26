import type { Round } from '../api/client';

export type SuggestButtonState = { enabled: boolean; reason?: string };

export function deriveSuggestState(round: Round | null): SuggestButtonState {
  if (round === null) return { enabled: false, reason: 'No round is open' };
  if (round.status === 'OPEN') return { enabled: true };
  if (round.status === 'CLOSED') return { enabled: false, reason: 'The round is closed' };
  return { enabled: false, reason: 'No round is open' };
}
