// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { JournalPane } from '../src/components/JournalPane';
import { GameLayout } from '../src/components/GameLayout';
import { useSessionStore } from '../src/store/sessionStore';
import { buildSnapshot } from '../src/runtime/sessionSnapshot';
import { createInitialState } from '@game/state/gameState';
import { scene, world } from '../src/runtime/content';

vi.mock('phaser', () => ({ default: { AUTO: 0, Scale: { FIT: 3, CENTER_BOTH: 1 }, Game: class {}, Scene: class {} } }));
vi.mock('../src/components/PhaserHost', () => ({ PhaserHost: () => <div data-testid='room' /> }));
vi.mock('../src/theme/loadFonts', () => ({ loadFonts: vi.fn(() => Promise.resolve()) }));
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });

const events = [
  { kind: 'dialogue', at: '2026-01-01T10:00:00.000Z', text: 'oldest talk' },
  { kind: 'action', at: '2026-01-01T11:00:00.000Z', text: 'middle action' },
  { kind: 'item', at: '2026-01-01T12:00:00.000Z', text: 'found an item' },
  { kind: 'discovery', at: '2026-01-01T13:00:00.000Z', text: 'newest discovery' },
] as const;

afterEach(cleanup);

describe('JournalPane', () => {
  it('JournalPane lists newest first with icons, time and empty state', () => {
    // Given three events t1 < t2 < t3, when rendered, then rows read t3, t2, t1 with a distinct kit icon and a time each
    const three = [
      { kind: 'dialogue', at: '2026-01-01T10:00:00.000Z', text: 't1 text' },
      { kind: 'action', at: '2026-01-01T11:00:00.000Z', text: 't2 text' },
      { kind: 'item', at: '2026-01-01T12:00:00.000Z', text: 't3 text' },
    ] as const;
    const { unmount } = render(<JournalPane events={[...three]} />);
    const rows = screen.getAllByTestId('event-row');
    expect(rows.map((r) => /t\d/.exec(r.textContent ?? '')?.[0])).toEqual(['t3', 't2', 't1']);
    const srcs = rows.map((r) => r.querySelector('img')?.getAttribute('src') ?? '');
    expect(srcs.every((x) => x.startsWith('/assets/ui/'))).toBe(true);
    expect(new Set(srcs).size).toBe(3);
    for (const r of rows) expect(r.querySelector('time')?.textContent?.trim()).toBeTruthy();
    unmount();

    // Given no events, then the kit empty-state image and a 16 px sentence show, with no entries
    render(<JournalPane events={[]} />);
    const empty = screen.getByTestId('event-empty');
    expect(empty.querySelector('img')?.getAttribute('src')).toMatch(/^\/assets\/ui\//);
    const sentence = Array.from(empty.querySelectorAll<HTMLElement>('*')).find(
      (el) => Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent!.trim() !== ''),
    ) ?? empty;
    expect(parseFloat(sentence.style.fontSize)).toBeGreaterThanOrEqual(16);
    expect(screen.queryAllByTestId('event-row')).toHaveLength(0);
  });

  it('lists entries newest first', () => {
    render(<JournalPane events={[...events]} />);
    const rows = screen.getAllByTestId('event-row');
    expect(rows).toHaveLength(4);
    expect(rows[0]).toHaveTextContent('newest discovery');
    expect(rows[3]).toHaveTextContent('oldest talk');
  });

  it('shows the kit icon for each kind and a time on every row', () => {
    render(<JournalPane events={[...events]} />);
    const rows = screen.getAllByTestId('event-row');
    const srcs = rows.map((r) => r.querySelector('img')?.getAttribute('src') ?? '');
    expect(srcs.every((s) => s.startsWith('/assets/ui/'))).toBe(true);
    expect(new Set(srcs).size).toBe(4);
    for (const r of rows) {
      const t = r.querySelector('time');
      expect(t).not.toBeNull();
      expect(t?.textContent?.trim()).not.toBe('');
    }
  });

  it('shows the kit empty-state image and message with no events', () => {
    render(<JournalPane events={[]} />);
    const empty = screen.getByTestId('event-empty');
    expect(empty.querySelector('img')).toHaveAttribute('src', '/assets/ui/empty-state.png');
    expect(empty.textContent?.trim().length).toBeGreaterThan(0);
    expect(screen.queryAllByTestId('event-row')).toHaveLength(0);
  });

  it('saved snapshot entries carry no time field', () => {
    const snap = buildSnapshot({
      started: true, boy: null, storyLog: [{ speaker: 'Mum', text: 'hi' }],
      story: { speaker: '', line: '', choices: [] }, openTab: 'log', panelCollapsed: false,
      soundEnabled: true, state: createInitialState(world, scene),
    } as never);
    for (const e of snap.storyLog) expect(Object.keys(e).sort()).toEqual(['speaker', 'text']);
  });

  it.each([[375, 812], [1440, 900]])('Journey log tab in GameLayout renders story history newest first with times at %i x %i', (w, h) => {
    // Given three story entries in the session, when the Journey log tab is opened,
    // then JournalPane lists them newest first, each with an icon and a time, and the snapshot stays timeless.
    window.innerWidth = w;
    window.innerHeight = h;
    useSessionStore.setState({
      storyLog: [
        { speaker: 'Mum', text: 'first line' },
        { speaker: '', text: 'second line' },
        { speaker: 'Dad', text: 'third line' },
      ],
    });
    render(<GameLayout header={<div />} scene={<div />} story={<div />} />);
    act(() => {
      fireEvent.click(screen.getByRole('tab', { name: 'Journey log' }));
    });
    const pane = screen.getByTestId('journal-pane');
    const rows = within(pane).getAllByTestId('event-row');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent('third line');
    expect(rows[2]).toHaveTextContent('first line');
    for (const r of rows) {
      expect(r.querySelector('img')?.getAttribute('src')).toMatch(/^\/assets\/ui\//);
      expect(r.querySelector('time')?.textContent?.trim()).toBeTruthy();
    }
    expect(JSON.stringify(useSessionStore.getState().storyLog)).not.toMatch(/"at"|"time"/);
    expect(screen.queryByTestId('event-log')).toBeNull();
  });
});

describe('journalPane', () => {
  afterEach(cleanup);

  it('one entry per event, newest first', () => {
    // Given three consecutive door entries from one event and a newer event, then the door shows once and the newer event is first.
    const door = (n: number) => ({ id: 'ev-door', kind: 'action' as const, at: '2026-01-01T10:00:00.000Z', text: 'The boy opens the door' });
    const evs = [door(1), door(2), door(3), { id: 'ev-key', kind: 'item' as const, at: '2026-01-01T11:00:00.000Z', text: 'Found the key' }];
    render(<JournalPane events={evs} />);
    const rows = screen.getAllByTestId('event-row');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('Found the key');
    expect(rows[1]).toHaveTextContent('The boy opens the door');
  });

  it('icons by kind', () => {
    const kinds = ['action', 'dialogue', 'discovery', 'item'] as const;
    render(<JournalPane events={kinds.map((k, i) => ({ id: `e${i}`, kind: k, at: `2026-01-01T1${i}:00:00.000Z`, text: `text ${k}` }))} />);
    for (const k of kinds) {
      const row = screen.getByText(`text ${k}`).closest('[data-testid="event-row"]') as HTMLElement;
      expect(row.querySelector('img')).toHaveAttribute('src', `/assets/ui/icon-${k}.png`);
    }
  });

  it('text never under time at 375', () => {
    window.innerWidth = 375;
    window.innerHeight = 812;
    const long = 'A very long journal sentence '.repeat(10).trim();
    render(<JournalPane events={[{ id: 'e1', kind: 'dialogue', at: '2026-01-01T10:00:00.000Z', text: long }]} />);
    const row = screen.getByTestId('event-row');
    const time = row.querySelector('time') as HTMLElement;
    const textEl = Array.from(row.querySelectorAll<HTMLElement>('*')).find((el) => el.textContent === long && el !== row) as HTMLElement;
    expect(textEl).toBeDefined();
    expect(textEl.contains(time)).toBe(false);
    expect(time.contains(textEl)).toBe(false);
    expect(['flex', 'grid']).toContain(row.style.display);
    expect(row.style.flexWrap).not.toBe('wrap');
    const s = textEl.style;
    const ownColumn = s.minWidth === '0px' || s.minWidth === '0' || s.flex !== '' || s.flexGrow !== '';
    const truncOrWrap = s.textOverflow === 'ellipsis' || ['break-word', 'anywhere'].includes(s.overflowWrap) || s.wordBreak === 'break-word' || s.whiteSpace === 'normal';
    expect(ownColumn).toBe(true);
    expect(truncOrWrap).toBe(true);
  });

  it('empty state', () => {
    const { container } = render(<JournalPane events={[]} />);
    const empty = screen.getByTestId('event-empty');
    expect(empty.querySelector('img')).toHaveAttribute('src', '/assets/ui/empty-state.png');
    expect(empty.textContent?.trim().length).toBeGreaterThan(0);
    for (const img of Array.from(container.querySelectorAll('img'))) expect(img.getAttribute('src')).toBeTruthy();
  });
});

describe('JournalPane tab content', () => {
  it('Journey log tab still shows entries and its empty text', () => {
    // Given no events, the empty text shows; given two events, both show.
    const { unmount } = render(<JournalPane events={[]} />);
    expect(screen.getByText('Nothing has happened yet.')).toBeInTheDocument();
    unmount();
    render(<JournalPane events={[events[0], events[1]]} />);
    expect(screen.getByText('oldest talk')).toBeInTheDocument();
    expect(screen.getByText('middle action')).toBeInTheDocument();
    expect(screen.queryByTestId('event-empty')).toBeNull();
  });

  it('selecting the log tab shows JournalPane and the story tab shows only the story', async () => {
    // Given 375x812 with events, then Journey log shows JournalPane, and Story shows the story with no log bar.
    window.innerWidth = 375;
    window.innerHeight = 812;
    useSessionStore.setState({ storyLog: [{ speaker: '', text: 'hello' }, { speaker: '', text: 'found key' }] });
    render(<GameLayout header={<div />} scene={<div />} story={<div data-testid='story-panel' />} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Journey log' }));
    expect(screen.getByTestId('journal-pane')).toBeInTheDocument();
    expect(screen.queryByTestId('story-panel')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Story' }));
    expect(screen.getByTestId('story-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('journal-pane')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Event log' })).toBeNull();
  });
});
