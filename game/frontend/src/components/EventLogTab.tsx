import { BODY_FONT_FAMILY } from '../theme/fonts';

export type EventKind = 'dialogue' | 'action' | 'item' | 'discovery';

export interface JournalEvent {
  kind: EventKind;
  /** ISO timestamp of the entry. */
  at: string;
  text: string;
}

export interface EventLogTabProps {
  events: readonly JournalEvent[];
}

const ICON_BY_KIND = {
  dialogue: '/assets/ui/icon-dialogue.png',
  action: '/assets/ui/icon-action.png',
  item: '/assets/ui/icon-item.png',
  discovery: '/assets/ui/icon-discovery.png',
} as const;

// Journal of the events, newest first, in a scrollable list. With no events it shows the empty state.
export function EventLogTab({ events }: EventLogTabProps) {
  const sorted = [...events].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return (
    <section
      data-testid="event-log"
      style={{
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        padding: 8,
        fontFamily: BODY_FONT_FAMILY,
        fontSize: 16,
        lineHeight: 1.5,
        color: 'var(--theme-text)',
      }}
    >
      {sorted.length === 0 ? (
        <div data-testid="event-empty" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
          <img src="/assets/ui/empty-state.png" alt="" width={128} height={128} />
          <p style={{ margin: 0, textAlign: 'center' }}>
            Your story is just beginning. Explore the room and your journey will appear here.
          </p>
        </div>
      ) : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {sorted.map((e, index) => (
            <li key={index} data-testid="event-row" data-kind={e.kind} style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
              <img src={ICON_BY_KIND[e.kind]} alt="" width={24} height={24} />
              <span style={{ flex: 1 }}>{e.text}</span>
              <time dateTime={e.at}>{new Date(e.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
