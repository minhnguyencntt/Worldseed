// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EventLogTab } from '../src/components/EventLogTab';

type Kind = 'dialogue' | 'action' | 'item' | 'discovery';
const ev = (kind: Kind, at: string, text = `${kind} text`) => ({ kind, at, text });

function setViewport(w: number, h: number) {
  window.innerWidth = w;
  window.innerHeight = h;
}

describe('EventLogTab', () => {
  beforeEach(() => setViewport(375, 812));
  afterEach(() => cleanup());

  it('eventLogTab renders kinds newest first at 375x812', () => {
    // Given four events of different kinds and times, when EventLogTab renders,
    // then rows are newest first with their kind icon and a time element.
    const events = [
      ev('dialogue', '2026-01-01T10:00:00.000Z'),
      ev('action', '2026-01-01T10:05:00.000Z'),
      ev('item', '2026-01-01T10:10:00.000Z'),
      ev('discovery', '2026-01-01T10:15:00.000Z'),
    ];
    render(<EventLogTab events={events} />);
    const rows = screen.getAllByTestId('event-row');
    expect(rows.map((r) => r.getAttribute('data-kind'))).toEqual(['discovery', 'item', 'action', 'dialogue']);
    for (const row of rows) {
      const kind = row.getAttribute('data-kind') as Kind;
      expect(row.querySelector('img')).toHaveAttribute('src', `/assets/ui/icon-${kind}.png`);
      const source = events.find((e) => e.kind === kind)!;
      const time = row.querySelector('time') as HTMLTimeElement;
      expect(time).toHaveAttribute('datetime', source.at);
      expect(time.textContent).toBe(
        new Date(source.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      );
    }
  });

  it('eventLogTab scrolls its list', () => {
    // Given 30 events, when EventLogTab renders, then the root scrolls vertically and holds every row.
    const events = Array.from({ length: 30 }, (_, i) =>
      ev('action', new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(), `e${i}`),
    );
    render(<EventLogTab events={events} />);
    const root = screen.getByTestId('event-log');
    expect(root.style.overflowY).toBe('auto');
    expect(within(root).getAllByTestId('event-row')).toHaveLength(30);
  });

  it('eventLogTab shows empty state with illustration and message', () => {
    // Given no events, when EventLogTab renders, then the empty-state image and friendly message show.
    render(<EventLogTab events={[]} />);
    const empty = screen.getByTestId('event-empty');
    expect(empty.querySelector('img')).toHaveAttribute('src', '/assets/ui/empty-state.png');
    expect(empty.textContent).toMatch(/Your story is just beginning/);
    expect(screen.queryByText('Nothing has happened yet')).toBeNull();
  });

  it('eventLogTab empty state replaces the old flat bar text', () => {
    // Given no events, when EventLogTab renders, then the old text is gone and the new empty state shows.
    render(<EventLogTab events={[]} />);
    expect(screen.queryByText('Nothing has happened yet')).toBeNull();
    expect(screen.getByTestId('event-empty').querySelector('img')).toHaveAttribute(
      'src',
      '/assets/ui/empty-state.png',
    );
    expect(screen.getByText(/Your story is just beginning/)).toBeInTheDocument();
  });
});
