import { useEffect, useState, type RefObject } from 'react';
import { MAX_PER_PLAYER, MAX_PROMPT_LENGTH } from '../api/client';
import { cn } from '../lib/utils';
import { formatCountdown } from '../lib/countdown';
import { useUiStore } from '../store/uiStore';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';
import { HistoryList } from './contribution/HistoryList';
import { useContributionHistory } from './contribution/useContributionHistory';
import { useContributionSubmit } from './contribution/useContributionSubmit';

export { errorMessage } from './contribution/messages';
export type { HistoryStatus } from './contribution/messages';

export interface ContributionSheetProps {
  open: boolean;
  onClose: () => void;
  roundId: string;
  returnFocusRef?: RefObject<HTMLElement | null>;
}

export function ContributionSheet({ open, onClose, roundId, returnFocusRef }: ContributionSheetProps) {
  const round = useUiStore((s) => s.round);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const { entries, setEntries, historyStatus, retry } = useContributionHistory(open, roundId);
  const {
    text,
    error,
    validation,
    success,
    remaining,
    length,
    overLimit,
    submitting,
    handleSubmit,
    onTextChange,
  } = useContributionSubmit(entries, setEntries);

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent
        className={cn(
          'sf-frame-parchment inset-x-0 bottom-0 top-auto w-full max-w-none translate-x-0 translate-y-0 rounded-t-lg z-10 max-h-[70vh] overflow-y-auto p-sf-4 text-sf-md',
          'sm:bottom-auto sm:w-[min(640px,calc(100vw-2rem))] sm:max-w-none sm:rounded-lg z-[30]',
        )}
        onCloseAutoFocus={(event) => {
          if (returnFocusRef?.current) {
            event.preventDefault();
            returnFocusRef.current.focus();
          }
        }}
      >
        <DialogTitle>Suggest What Happens Next</DialogTitle>
        <p>{`Contributions left: ${Math.max(remaining, 0)}`}</p>
        <DialogDescription>Ideas are considered when the Round closes.</DialogDescription>
        {round ? (
          <>
            <p>{`Round ${round.number}`}</p>
            <p>{`Time left ${formatCountdown(round.ends_at, now)}`}</p>
          </>
        ) : null}

        <form onSubmit={handleSubmit}>
          <label htmlFor="contribution-idea">Your idea</label>
          <textarea
            id="contribution-idea"
            value={text}
            onChange={(e) => onTextChange(e.target.value)}
            rows={4}
            aria-invalid={validation !== undefined || overLimit}
            aria-describedby={
              validation
                ? 'contribution-idea-error'
                : ['contribution-idea-count', overLimit ? 'contribution-idea-limit' : undefined].filter(Boolean).join(' ')
            }
          />
          <p id="contribution-idea-count">{`${length} / ${MAX_PROMPT_LENGTH}`}</p>
          <button type="submit" disabled={remaining <= 0 || length === 0 || overLimit || submitting} aria-busy={submitting}>{submitting ? 'Sending…' : 'Send'}</button>
        </form>
        {validation && <p id="contribution-idea-error" role="alert">{validation}</p>}
        {overLimit && <p id="contribution-idea-limit" role="alert">{`Too long: ${length} / ${MAX_PROMPT_LENGTH}`}</p>}
        {remaining <= 0 && <p id="contribution-idea-quota" role="alert">You have used all your suggestions this round</p>}

        {error && <p role="alert">{error}</p>}
        {success && <p id="contribution-idea-success" role="status" data-testid="contribution-success">{success}</p>}
        <HistoryList historyStatus={historyStatus} entries={entries} onRetry={retry} />

        <button
          type="button"
          onClick={() => {
            useUiStore.setState({ modal: null });
            onClose();
          }}
        >
          Close
        </button>
      </DialogContent>
    </Dialog>
  );
}
