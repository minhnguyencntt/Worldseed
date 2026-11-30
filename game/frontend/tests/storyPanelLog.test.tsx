// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { JournalPane } from '../src/components/JournalPane';
import { StoryPanel } from '../src/components/StoryPanel';
import { useGameStore } from '../src/store/gameStore';

describe('Story pane has no event log; the Journey log pane lists history', () => {
  afterEach(() => {
    cleanup();
  });

  it('StoryPanel renders no Event log region or Story history list even when history exists', () => {
    useGameStore.getState().hydrate();
    useGameStore.getState().setState((prev) => ({ ...prev, history: ['a', 'b'] }));
    render(<StoryPanel />);

    expect(screen.queryByRole('region', { name: 'Event log' })).toBeNull();
    expect(screen.queryByRole('list', { name: 'Story history' })).toBeNull();
  });

  it('JournalPane lists entries, newest first', () => {
    render(
      <JournalPane
        events={[
          { kind: 'action', at: '2026-01-01T10:00:00Z', text: 'a', id: 'a' },
          { kind: 'action', at: '2026-01-01T10:05:00Z', text: 'b', id: 'b' },
        ]}
      />,
    );

    const items = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([expect.stringContaining('b'), expect.stringContaining('a')]);
  });

  it('JournalPane shows the empty message when there are no entries', () => {
    render(<JournalPane events={[]} />);

    expect(screen.getByText('Nothing has happened yet.')).toBeInTheDocument();
    expect(screen.queryByRole('list')).toBeNull();
  });
});
