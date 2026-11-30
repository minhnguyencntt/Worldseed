// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const fixture = vi.hoisted(() => ({
  events: [] as Array<{ kind: string; at: string; text: string }>,
  inventory: [] as string[],
}));

vi.mock('../src/components/PhaserHost', () => ({ PhaserHost: () => <div data-testid='room' /> }));
vi.mock('phaser', () => ({ default: {} }));
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
vi.mock('../src/phaser/createGame', () => ({
  createGame: vi.fn(() => ({ scale: { setZoom: vi.fn(), refresh: vi.fn() }, destroy: vi.fn() })),
}));
vi.mock('../src/theme/loadFonts', () => ({ loadFonts: vi.fn(() => Promise.resolve()) }));
vi.mock('../src/store/gameStore', () => ({
  useGameStore: (selector: (s: unknown) => unknown) =>
    selector({
      state: { inventory: fixture.inventory, history: [], events: fixture.events },
      events: fixture.events,
    }),
}));

import { GameLayout } from '../src/components/GameLayout';
import { GameTabs } from '../src/components/GameTabs';

function setViewport(width: number, height: number) {
  window.innerWidth = width;
  window.innerHeight = height;
  act(() => {
    window.dispatchEvent(new Event('resize'));
  });
}

function fill(withData: boolean) {
  fixture.events = withData
    ? [
        { kind: 'dialogue', at: '2026-01-01T10:00:00.000Z', text: 'hello' },
        { kind: 'item', at: '2026-01-01T10:05:00.000Z', text: 'found key' },
      ]
    : [];
  fixture.inventory = withData ? ['key'] : [];
}

function renderLayout() {
  return render(
    <GameLayout
      scene={<div data-testid='room' />}
      story={<div data-testid='story-panel' />}
      inventoryLog={<div data-testid='inventory-log' />}
    />,
  );
}

describe('game tabs', () => {
  afterEach(() => cleanup());

  it('mobile shows exactly one pane at a time at 375x812', () => {
    // Given a layout with events and items at 375x812, when Story, Journey log and Inventory are clicked in turn,
    // then exactly one pane is in the document at each step.
    setViewport(375, 812);
    fill(true);
    renderLayout();
    const panes = () => ({
      story: screen.queryAllByTestId('story-panel').length,
      log: screen.queryAllByTestId('journal-pane').length,
      inventory: screen.queryAllByRole('list', { name: 'Inventory' }).length,
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Story' }));
    expect(panes()).toEqual({ story: 1, log: 0, inventory: 0 });
    fireEvent.click(screen.getByRole('tab', { name: 'Journey log' }));
    expect(panes()).toEqual({ story: 0, log: 1, inventory: 0 });
    fireEvent.click(screen.getByRole('tab', { name: 'Inventory' }));
    expect(panes()).toEqual({ story: 0, log: 0, inventory: 1 });
  });

  it('desktop 1440x900 shows the story beside a Journey log / Inventory tab pair', () => {
    // Given 1440x900, then the story is visible in the side column and the tablist has two tabs.
    setViewport(1440, 900);
    fill(true);
    renderLayout();
    expect(within(screen.getByTestId('side-column')).getByTestId('story-panel')).toBeInTheDocument();
    const tabs = within(screen.getByRole('tablist')).getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['Journey log', 'Inventory']);
  });

  it('tabs are 44 px tall and 8 px apart at 375x812', () => {
    setViewport(375, 812);
    render(<GameTabs tabs={['story', 'log', 'inventory']} active='story' onChange={vi.fn()} />);
    for (const tab of screen.getAllByRole('tab')) expect(parseFloat(tab.style.minHeight || tab.style.height)).toBeGreaterThanOrEqual(44);
    expect(screen.getByRole('tablist').style.gap).toBe('8px');
  });
});
