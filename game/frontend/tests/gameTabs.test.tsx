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
import { HEADER_HEIGHT, sheetHeightFor, sideColumnWidth, storyPanelRect } from '../src/components/canvasRect';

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

describe('game tabs and layout', () => {
  afterEach(() => cleanup());

  it('mobile tab bar has 44px tabs at 375x812', () => {
    // Given GameTabs with story, log and inventory at 375 wide,
    // when it renders, then there are three 44px tabs and a click reports the chosen tab.
    setViewport(375, 812);
    const onChange = vi.fn();
    render(<GameTabs tabs={['story', 'log', 'inventory']} active='story' onChange={onChange} />);
    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(3);
    for (const tab of tabs) {
      expect(tab.style.height).toBe('44px');
      expect(tab.style.minHeight).toBe('44px');
    }
    expect(screen.getByRole('tablist').style.gap).toBe('8px');
    fireEvent.click(screen.getByRole('tab', { name: 'Journey log' }));
    expect(onChange).toHaveBeenCalledWith('log');
  });

  it('mobile shows one pane at a time at 375x812', () => {
    // Given a layout with events and items at 375x812, when tabs are clicked,
    // then exactly one pane is rendered at each step.
    setViewport(375, 812);
    fill(true);
    renderLayout();
    expect(screen.getByTestId('story-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('event-log')).toBeNull();
    expect(screen.queryAllByTestId('inventory-slot')).toHaveLength(0);

    fireEvent.click(screen.getByRole('tab', { name: 'Journey log' }));
    expect(screen.getByTestId('event-log')).toBeInTheDocument();
    expect(screen.queryByTestId('story-panel')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Inventory' }));
    expect(screen.getAllByTestId('inventory-slot').length).toBeGreaterThan(0);
    expect(screen.queryByTestId('event-log')).toBeNull();
  });

  it('desktop 1440x900 places story and log/inventory in side column', () => {
    // Given 1440x900, then story and inventory rects share the side column x
    // and the layout shows the story and a two-tab tablist.
    setViewport(1440, 900);
    fill(true);
    const rects = storyPanelRect({
      viewportWidth: 1440,
      viewportHeight: 900,
      headerHeight: HEADER_HEIGHT,
      placement: 'docked',
      sheetHeight: sheetHeightFor(1440, 900),
    });
    const x = 1440 - sideColumnWidth(1440);
    expect(rects.story.x).toBe(x);
    expect(rects.inventory.x).toBe(x);

    renderLayout();
    expect(screen.getByTestId('story-panel')).toBeInTheDocument();
    const tabs = within(screen.getByRole('tablist')).getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['Journey log', 'Inventory']);
  });

  it('journey log pane never shows the old flat bar text', () => {
    // Given 1440x900 with no events, when the Journey log tab is selected,
    // then the new empty state shows and the old text does not.
    setViewport(1440, 900);
    fill(false);
    renderLayout();
    fireEvent.click(screen.getByRole('tab', { name: 'Journey log' }));
    expect(screen.getByTestId('event-empty').querySelector('img')).toHaveAttribute(
      'src',
      '/assets/ui/empty-state.png',
    );
    expect(screen.queryByText('Nothing has happened yet')).toBeNull();
  });
});
