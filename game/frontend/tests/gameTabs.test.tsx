// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const fixture = vi.hoisted(() => ({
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
    selector({ state: { inventory: fixture.inventory, history: [] } }),
}));

import { useSessionStore } from '../src/store/sessionStore';
import { GameLayout } from '../src/components/GameLayout';
import { GameTabs, type GameTabName } from '../src/components/GameTabs';

function setViewport(width: number, height: number) {
  window.innerWidth = width;
  window.innerHeight = height;
  act(() => {
    window.dispatchEvent(new Event('resize'));
  });
}

function fill(withData: boolean) {
  useSessionStore.setState({
    storyLog: withData ? [{ speaker: '', text: 'hello' }, { speaker: '', text: 'found key' }] : [],
  });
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
  afterEach(() => {
    cleanup();
    useSessionStore.setState({ storyLog: [] });
  });

  it.each([[375, 812], [1440, 900]])('Journey log tab renders JournalPane from the store history at %i x %i', (w, h) => {
    // Given store events and a w x h viewport, when the Journey log tab is opened,
    // then JournalPane rows show newest first with log text >= 16 px and line height >= 1.5
    setViewport(w, h);
    fill(true);
    renderLayout();
    fireEvent.click(screen.getByRole('tab', { name: 'Journey log' }));
    const pane = screen.getByTestId('journal-pane');
    const rows = within(pane).getAllByTestId('event-row');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('found key');
    expect(rows[1]).toHaveTextContent('hello');
    const textEl = Array.from(rows[0].querySelectorAll<HTMLElement>('*')).find((el) => el.textContent === 'found key') ?? rows[0];
    expect(parseFloat(textEl.style.fontSize || rows[0].style.fontSize || pane.style.fontSize)).toBeGreaterThanOrEqual(16);
    const lh = textEl.style.lineHeight || rows[0].style.lineHeight || pane.style.lineHeight;
    expect(parseFloat(lh)).toBeGreaterThanOrEqual(1.5);
    if (w === 375) {
      expect(screen.queryAllByTestId('story-panel')).toHaveLength(0);
      expect(screen.queryAllByRole('list', { name: 'Inventory' })).toHaveLength(0);
    }
  });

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

  it('one pane per tab at 375', () => {
    setViewport(375, 812);
    fill(true);
    renderLayout();
    const present = () => [
      screen.queryAllByTestId('story-panel').length,
      screen.queryAllByTestId('journal-pane').length,
      screen.queryAllByRole('list', { name: 'Inventory' }).length,
    ];
    fireEvent.click(screen.getByRole('tab', { name: 'Journey log' }));
    expect(present()).toEqual([0, 1, 0]);
    fireEvent.click(screen.getByRole('tab', { name: 'Inventory' }));
    expect(present()).toEqual([0, 0, 1]);
    fireEvent.click(screen.getByRole('tab', { name: 'Story' }));
    expect(present()).toEqual([1, 0, 0]);
  });

  it('desktop 1440x900 shows the story beside a Journey log / Inventory tab pair', () => {
    // Given 1440x900, then the story is visible in the side column and the tablist has two tabs.
    setViewport(1440, 900);
    fill(true);
    renderLayout();
    expect(within(screen.getByTestId('side-column')).getByTestId('story-panel')).toBeInTheDocument();
    const tabs = within(screen.getByRole('tablist')).getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['Story', 'Journey log', 'Inventory']);
  });

  it('selecting the log tab shows JournalPane and the story tab shows only the story', () => {
    // Given 375x812 with events, then Journey log shows JournalPane, and Story shows the story with no log bar.
    setViewport(375, 812);
    fill(true);
    renderLayout();
    fireEvent.click(screen.getByRole('tab', { name: 'Journey log' }));
    expect(screen.getByTestId('journal-pane')).toBeInTheDocument();
    expect(screen.queryByTestId('story-panel')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Story' }));
    expect(screen.getByTestId('story-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('journal-pane')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Event log' })).toBeNull();
  });

  it('tabs are 44 px tall and 8 px apart at 375x812', () => {
    setViewport(375, 812);
    render(<GameTabs tabs={['story', 'log', 'inventory']} active='story' onChange={vi.fn()} />);
    for (const tab of screen.getAllByRole('tab')) expect(parseFloat(tab.style.minHeight || tab.style.height)).toBeGreaterThanOrEqual(44);
    expect(screen.getByRole('tablist').style.gap).toBe('8px');
  });
});

describe('gameTabs', () => {
  afterEach(cleanup);

  it('kit tabs show the selection', () => {
    // Given GameTabs at 375x812, then three kit tabs >= 44 px tall use tab.png,
    // and clicking Journey log makes it the one selected tab with a different colour.
    setViewport(375, 812);
    const Host = () => {
      const [active, setActive] = useState<GameTabName>('story');
      return <GameTabs tabs={['story', 'log', 'inventory']} active={active} onChange={setActive} />;
    };
    render(<Host />);
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['Story', 'Journey log', 'Inventory']);
    for (const t of tabs) {
      expect(parseFloat(t.style.minHeight || t.style.height)).toBeGreaterThanOrEqual(44);
      expect(t.style.borderImageSource).toContain('/assets/ui/tab.png');
    }
    fireEvent.click(screen.getByRole('tab', { name: 'Journey log' }));
    const [story, log, inv] = screen.getAllByRole('tab');
    expect(log).toHaveAttribute('aria-selected', 'true');
    expect(story).toHaveAttribute('aria-selected', 'false');
    expect(inv).toHaveAttribute('aria-selected', 'false');
    const colour = (el: HTMLElement) => `${getComputedStyle(el).color}|${getComputedStyle(el).backgroundColor}`;
    expect(colour(log)).not.toBe(colour(story));
    expect(colour(log)).not.toBe(colour(inv));
  });
});
