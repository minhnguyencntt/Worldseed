// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { JournalPane } from '../src/components/JournalPane';
import { GameTabs } from '../src/components/GameTabs';

vi.mock('phaser', () => ({ default: {} }));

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

  it('shows one distinct icon per kind', () => {
    render(<JournalPane events={[...events]} />);
    const rows = screen.getAllByTestId('event-row');
    const srcs = rows.map((r) => r.querySelector('img')?.getAttribute('src'));
    expect(srcs.every(Boolean)).toBe(true);
    expect(new Set(srcs).size).toBe(4);
    for (const r of rows) expect(r.getAttribute('data-kind')).toMatch(/^(dialogue|action|item|discovery)$/);
  });

  it('shows a time on every row', () => {
    render(<JournalPane events={[...events]} />);
    for (const r of screen.getAllByTestId('event-row')) {
      const t = r.querySelector('time');
      expect(t).not.toBeNull();
      expect(t?.getAttribute('dateTime')).toBeTruthy();
      expect(t?.textContent?.trim()).not.toBe('');
    }
  });

  it('shows an empty state with an illustration when there are no entries', () => {
    render(<JournalPane events={[]} />);
    const empty = screen.getByTestId('event-empty');
    expect(empty.querySelector('img')).not.toBeNull();
    expect(empty.textContent?.trim().length).toBeGreaterThan(0);
    expect(screen.queryAllByTestId('event-row')).toHaveLength(0);
  });

  it('at 375x812 journal, story and inventory share one tab bar', () => {
    window.innerWidth = 375;
    window.innerHeight = 812;
    render(<GameTabs tabs={['story', 'log', 'inventory']} active="log" onChange={() => {}} />);
    const bars = screen.getAllByRole('tablist');
    expect(bars).toHaveLength(1);
    const names = within(bars[0]).getAllByRole('tab').map((t) => t.textContent);
    expect(names).toEqual(['Story', 'Journey log', 'Inventory']);
  });
});
