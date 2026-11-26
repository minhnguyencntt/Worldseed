import { useCallback, useEffect, useRef, useState, type SetStateAction } from 'react';
import { listMine } from '../../api/client';
import type { Entry, HistoryStatus } from './messages';

interface HistoryState {
  status: HistoryStatus;
  entries: Entry[];
}

export function useContributionHistory(open: boolean, roundId: string | null) {
  // Status and entries live in one state value so they always change together.
  const [state, setState] = useState<HistoryState>({ status: 'loading', entries: [] });
  const [attempt, setAttempt] = useState(0);
  // The round id whose history was requested. A ref survives StrictMode's second
  // effect run, so the request is issued once per round id.
  const requestedFor = useRef<string | null>(null);
  // Token of the request whose result may still be applied. Setting a new token
  // (new round id or retry) makes any earlier, still-pending result stale.
  const activeRequest = useRef<object | null>(null);

  // Load the player's existing suggestions for this round when the sheet opens.
  useEffect(() => {
    if (!open) {
      // Closing the sheet drops any in-flight request so a late result is ignored,
      // and the next open issues a fresh request.
      requestedFor.current = null;
      activeRequest.current = null;
      return;
    }
    if (!roundId) {
      requestedFor.current = null;
      activeRequest.current = null;
      setState({ status: 'empty', entries: [] });
      return;
    }
    if (requestedFor.current === roundId) return;
    requestedFor.current = roundId;
    const request = {};
    activeRequest.current = request;
    setState((s) => ({ ...s, status: 'loading' }));
    listMine(roundId).then(
      (list) => {
        // Ignore a late result from a request that has been superseded.
        if (activeRequest.current !== request) return;
        // Merge rather than overwrite: entries sent or still sending while the
        // history request was in flight must survive the response.
        setState((s) => {
          const known = new Set(s.entries.map((e) => e.prompt));
          const history = list
            .filter((c) => !known.has(c.prompt))
            .map((c, i) => ({ key: -(i + 1), prompt: c.prompt, state: 'sent' as const, created_at: c.created_at }));
          const merged = [...history, ...s.entries];
          return {
            status: merged.length > 0 ? 'list' : 'empty',
            entries: merged,
          };
        });
      },
      () => {
        if (activeRequest.current !== request) return;
        // History is best-effort; the sheet still works without it.
        setState((s) => ({ ...s, status: 'error' }));
      },
    );
  }, [open, roundId, attempt]);

  // Same signature as the React setter it replaces: accepts a value or an updater.
  const setEntries = useCallback((action: SetStateAction<Entry[]>) => {
    setState((s) => {
      const next = typeof action === 'function' ? action(s.entries) : action;
      return { status: next.length > 0 ? 'list' : 'empty', entries: next };
    });
  }, []);

  // Restart a failed (or any) history load for the current round id.
  const retry = useCallback(() => {
    // Clear the guard so the effect re-issues the request for the same round.
    requestedFor.current = null;
    setState((s) => ({ ...s, status: 'loading' }));
    setAttempt((n) => n + 1);
  }, []);

  return {
    entries: state.entries,
    setEntries,
    historyStatus: state.status,
    retry,
  };
}
