import { useEffect, useRef, useState } from 'react';
import { listMine } from '../../api/client';
import type { Entry, HistoryStatus } from './messages';

export function useContributionHistory(open: boolean, roundId: string) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [reloadKey, setReloadKey] = useState(0);
  const [historyStatus, setHistoryStatus] = useState<HistoryStatus>('loading');
  // The round id whose history was requested. A ref survives StrictMode's second
  // effect run, so the request is issued once per round id.
  const requestedFor = useRef<string | null>(null);

  // Load the player's existing suggestions for this round when the sheet opens.
  useEffect(() => {
    if (!open || roundId === '') {
      if (roundId === '') requestedFor.current = null;
      return;
    }
    if (requestedFor.current === roundId) return;
    requestedFor.current = roundId;
    setHistoryStatus('loading');
    listMine(roundId).then(
      (list) => {
        // Ignore a late result for a round that is no longer the requested one.
        if (requestedFor.current !== roundId) return;
        // Merge rather than overwrite: entries sent or still sending while the
        // history request was in flight must survive the response.
        setEntries((prev) => {
          const known = new Set(prev.map((e) => e.prompt));
          const history = list
            .filter((c) => !known.has(c.prompt))
            .map((c, i) => ({ key: -(i + 1), prompt: c.prompt, state: 'sent' as const }));
          return [...history, ...prev];
        });
        setHistoryStatus('ready');
      },
      () => {
        if (requestedFor.current !== roundId) return;
        // History is best-effort; the sheet still works without it.
        setHistoryStatus('error');
      },
    );
  }, [open, roundId, reloadKey]);

  return {
    entries,
    setEntries,
    historyStatus,
    retry: () => {
      // Clear the guard so the effect re-issues the request for the same round.
      requestedFor.current = null;
      setReloadKey((k) => k + 1);
    },
  };
}
