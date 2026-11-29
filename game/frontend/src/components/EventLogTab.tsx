import { useSessionStore } from '../store/sessionStore';
import { bodyTextStyle } from '../theme/fonts';

export interface EventLogTabProps {
  /** Game-state history, shown when the restored session log is empty. */
  entries: readonly string[];
}

// Shows the restored session log in stored order; falls back to the game-state history when it is empty.
export function EventLogTab({ entries }: EventLogTabProps) {
  const storyLog = useSessionStore((s) => s.storyLog);
  const shown: readonly string[] = storyLog.length > 0 ? storyLog.map((e) => e.text) : entries;
  return (
    <ul style={{ color: 'var(--theme-text)', backgroundColor: 'var(--theme-surface)' }}>
      {shown.map((entry, index) => (
        <li key={index} style={bodyTextStyle}>{entry}</li>
      ))}
    </ul>
  );
}
