// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: { AUTO: 0, Scale: { FIT: 3, CENTER_BOTH: 1 }, Game: class {}, Scene: class {} } }));
vi.mock('../src/phaser/createGame', () => ({
  createGame: vi.fn(() => ({ scale: { displaySize: { width: 0, height: 0 } }, destroy: vi.fn() })),
}));
vi.mock('../src/phaser/BootScene', () => ({ BootScene: class BootScene {} }));
vi.mock('../src/theme/loadFonts', () => ({ loadFonts: vi.fn(() => Promise.resolve()) }));
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });

import { GameLayout } from '../src/components/GameLayout';
import { StoryPanel } from '../src/components/StoryPanel';

function setViewport(width: number, height: number) {
  window.innerWidth = width;
  window.innerHeight = height;
  act(() => {
    window.dispatchEvent(new Event('resize'));
  });
}

function renderLayout() {
  return render(
    <GameLayout header={<div data-testid="hdr" />} scene={<div />} story={<div data-testid="story-panel" />} />,
  );
}

describe('GameLayout shell', () => {
  afterEach(cleanup);

  it('mobile: header, game box and one pane in a column (375x812)', () => {
    // Given a 375x812 window, when GameLayout renders, then a 100dvh column holds header, game box and a single pane.
    setViewport(375, 812);
    renderLayout();
    const root = screen.getByTestId('game-layout');
    expect(root).toHaveClass('game-layout');
    const box = screen.getByTestId('game-box');
    expect(root).toContainElement(box);
    expect(root).toContainElement(screen.getByTestId('hdr'));
    expect(box.style.width).toBe('');
    expect(box.style.height).toBe('');
    expect(screen.queryByTestId('side-column')).toBeNull();
    expect(screen.getAllByRole('tab')).toHaveLength(3);
  });

  it('desktop: panes in side column (1440x900)', () => {
    // Given a 1440x900 window, when GameLayout renders, then the panes sit in the side column next to the game box.
    setViewport(1440, 900);
    renderLayout();
    const root = screen.getByTestId('game-layout');
    expect(root).toHaveClass('game-layout');
    const box = screen.getByTestId('game-box');
    expect(box.style.width).toBe('');
    expect(box.style.height).toBe('');
    const side = screen.getByTestId('side-column');
    expect(root).toContainElement(side);
    expect(side).not.toContainElement(box);
    expect(screen.getByTestId('story-panel')).toBeInTheDocument();
  });
});

describe('gameLayout tabs', () => {
  afterEach(cleanup);

  it('one pane per tab at 375', () => {
    // Given GameLayout at 375x812, when each tab is clicked, then exactly one pane is in the document.
    setViewport(375, 812);
    renderLayout();
    const count = () =>
      screen.queryAllByTestId('story-panel').length +
      screen.queryAllByTestId('journal-pane').length +
      screen.queryAllByRole('list', { name: 'Inventory' }).length;
    for (const name of ['Journey log', 'Inventory', 'Story']) {
      fireEvent.click(screen.getByRole('tab', { name }));
      expect(count(), name).toBe(1);
    }
  });
});

describe('GameLayout Story pane', () => {
  afterEach(cleanup);

  async function assertNoLogBar(w: number, h: number) {
    // Given the real StoryPanel in GameLayout on the story tab, then no 'Nothing has happened yet' log bar shows.
    setViewport(w, h);
    render(<GameLayout header={<div />} scene={<div />} story={<StoryPanel />} />);
    if (w === 375) fireEvent.click(screen.getByRole('tab', { name: 'Story' }));
    expect(screen.queryByText('Nothing has happened yet')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Event log' })).toBeNull();
  }

  it('Story pane renders no journey-log bar at 375 x 812', async () => {
    await assertNoLogBar(375, 812);
  });

  it('Story pane renders no journey-log bar at 1440 x 900', async () => {
    await assertNoLogBar(1440, 900);
  });
});
