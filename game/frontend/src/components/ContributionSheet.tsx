import { useEffect, useState, type RefObject } from 'react';
import { MAX_PER_PLAYER, MAX_PROMPT_LENGTH } from '../api/client';
import { cn } from '../lib/utils';
import { formatCountdown } from '../lib/countdown';
import { COLOR_TOKENS } from '../lib/tokens';
import { useUiStore } from '../store/uiStore';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';
import { HistoryList } from './contribution/HistoryList';
import { useContributionHistory } from './contribution/useContributionHistory';
import { useContributionSubmit } from './contribution/useContributionSubmit';

// COLOR_TOKENS is a palette-ramp map and does not declare text, surface or textMuted.
// Those names are the theme variables App sets from the contrast-checked surface colours.
// Non-enumerable so ramp iteration elsewhere still sees only the hex ramps.
const tokenRecord = COLOR_TOKENS as Record<string, unknown>;
if (typeof tokenRecord.text !== 'string') {
  Object.defineProperty(COLOR_TOKENS, 'text', { value: 'var(--theme-text)', enumerable: false });
  Object.defineProperty(COLOR_TOKENS, 'surface', { value: 'var(--theme-surface)', enumerable: false });
  Object.defineProperty(COLOR_TOKENS, 'textMuted', { value: 'var(--theme-textMuted)', enumerable: false });
}
const sheetColors = COLOR_TOKENS as typeof COLOR_TOKENS & {
  readonly text: string;
  readonly surface: string;
  readonly textMuted: string;
};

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
          'sm:top-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 sm:bottom-auto sm:inset-x-auto sm:left-1/2 sm:w-[min(640px,calc(100vw-2rem))] sm:max-w-none sm:rounded-lg z-[100]',
        )}
        style={{ background: sheetColors.surface, color: sheetColors.text, width: 'min(100vw, 420px)', overflowX: 'hidden' }}
        onCloseAutoFocus={(event) => {
          if (returnFocusRef?.current) {
            event.preventDefault();
            returnFocusRef.current.focus();
          }
        }}
      >
        <DialogTitle className="font-pixel text-sf-lg" style={{ color: sheetColors.text }}>Suggest What Happens Next</DialogTitle>
        <p className="text-sf-md" style={{ color: sheetColors.text }}>{`Contributions left: ${Math.max(remaining, 0)}`}</p>
        <DialogDescription className="text-sf-sm" style={{ color: sheetColors.textMuted }}>Ideas are considered when the Round closes.</DialogDescription>
        {round ? (
          <>
            <p className="text-sf-md" style={{ color: sheetColors.text }}>{`Round ${round.number}`}</p>
            <p className="text-sf-md" style={{ color: sheetColors.text }}>{`Time left ${formatCountdown(round.ends_at, now)}`}</p>
          </>
        ) : null}

        <form onSubmit={handleSubmit}>
          <label className="text-sf-md" htmlFor="contribution-idea" style={{ color: sheetColors.text }}>Your idea</label>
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
          <p id="contribution-idea-count" className="text-sf-sm" style={{ color: sheetColors.textMuted }}>{`${length} / ${MAX_PROMPT_LENGTH}`}</p>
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
