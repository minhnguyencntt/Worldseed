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
