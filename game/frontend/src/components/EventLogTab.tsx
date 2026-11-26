export interface EventLogTabProps {
  entries: readonly string[];
}

export function EventLogTab({ entries }: EventLogTabProps) {
  return (
    <ul style={{ color: 'var(--theme-text)', backgroundColor: 'var(--theme-surface)' }}>
      {entries.map((entry, index) => (
        <li key={index}>{entry}</li>
      ))}
    </ul>
  );
}
