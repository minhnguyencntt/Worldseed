import { bodyTextStyle } from '../theme/fonts';

export type JournalKind = 'dialogue' | 'action' | 'item' | 'discovery';

export interface JournalEntry {
  kind: JournalKind;
  /** ISO timestamp of the entry. */
  at: string;
  text: string;
  id?: string;
}

export type EventKind = JournalKind;
export type JournalEvent = JournalEntry;

export interface JournalPaneProps {
  events: readonly JournalEntry[];
}

const ICON: Record<JournalKind, string> = {
  dialogue: '/assets/ui/icon-dialogue.png',
  action: '/assets/ui/icon-action.png',
  item: '/assets/ui/icon-item.png',
  discovery: '/assets/ui/icon-discovery.png',
};

function fmt(at: string): string {
  return new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/**
 * Journey log: newest entry first, each row with a kind icon and time.
 * Empty state shows an illustration and 'Nothing has happened yet.'
 * On mobile the pane joins the shared story / log / inventory tab bar (see GameTabs).
 */
export function JournalPane({ events }: JournalPaneProps) {
  // Newest first by time; entries stamped in the same instant keep their arrival order (later is newer).
  // Entries sharing an id collapse to one (latest time, later arrival on ties); id-less entries are kept.
  const byId = new Map<string, { e: JournalEntry; i: number }>();
  const kept: { e: JournalEntry; i: number }[] = [];
  events.forEach((e, i) => {
    if (!e.id) {
      kept.push({ e, i });
      return;
    }
    const prev = byId.get(e.id);
    if (!prev || Date.parse(e.at) >= Date.parse(prev.e.at)) byId.set(e.id, { e, i });
  });
  const entries = [...byId.values(), ...kept]
    .sort((a, b) => Date.parse(b.e.at) - Date.parse(a.e.at) || b.i - a.i)
    .map(({ e }) => e);
  return (
    <section
      data-testid="journal-pane"
      style={{
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        padding: 8,
        ...bodyTextStyle,
        color: 'var(--theme-text)',
      }}
    >
      {entries.length === 0 ? (
        <div data-testid="event-empty" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
          <img src="/assets/ui/empty-state.png" alt="" width={128} height={128} />
          <p style={{ margin: 0, textAlign: 'center', ...bodyTextStyle }}>Nothing has happened yet.</p>
        </div>
      ) : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {entries.map((e, index) => (
            <li
              key={e.id ?? `${e.at}-${index}`}
              data-testid="event-row"
              data-kind={e.kind}
              style={{ display: 'flex', alignItems: 'flex-start', gap: 8, ...bodyTextStyle }}
            >
              <img src={ICON[e.kind]} alt="" width={24} height={24} style={{ flexShrink: 0 }} />
              <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere', whiteSpace: 'normal', ...bodyTextStyle }}>{e.text}</span>
              <time dateTime={e.at} style={{ flexShrink: 0, ...bodyTextStyle }}>{fmt(e.at)}</time>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
