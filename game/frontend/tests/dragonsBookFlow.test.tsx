// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { phaserToReact } from '../src/phaser/events';
import { useUiStore } from '../src/store/uiStore';
import { useGameStore } from '../src/store/gameStore';

let saved: unknown = null;
vi.mock('../src/runtime/storage', () => ({
  readSaved: () => saved,
  writeSaved: (state: unknown) => {
    saved = state;
    return true;
  },
}));

vi.mock('../src/components/PhaserHost', async () => {
  const { useEffect } = await import('react');
  const { useUiStore } = await import('../src/store/uiStore');
  return {
    PhaserHost: () => {
      useEffect(() => {
        useUiStore.getState().setCanvasLayout({ left: 0, top: 0, zoom: 1, dpr: 1 });
      }, []);
      return null;
    },
  };
});

vi.mock('../src/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/api/client')>();
  return { ...actual, getCurrentRound: vi.fn(() => Promise.resolve(null)) };
});

const { createGameMock } = vi.hoisted(() => ({
  createGameMock: vi.fn(() => ({ destroy: vi.fn(), scale: { setZoom: vi.fn(), refresh: vi.fn() } })),
}));
vi.mock('../src/phaser/createGame', () => ({ createGame: createGameMock }));
vi.mock('../src/phaser/BootScene', () => ({ BootScene: class BootScene {} }));
vi.mock('phaser', () => ({
  default: { AUTO: 0, Scale: { FIT: 3, CENTER_BOTH: 1 }, Game: class {}, Scene: class {} },
}));
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

describe('dragons book flow with null round', () => {
  beforeEach(() => {
    saved = null;
    useUiStore.setState(useUiStore.getInitialState(), true);
    useGameStore.getState().hydrate();
  });
  afterEach(cleanup);

  it('inspects the bookshelf, takes the book, reads ItemView and shows the inventory icon', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'BEGIN' }));

    await waitFor(() => {
      expect(screen.getByTestId('round-pill')).toHaveAttribute('data-state', 'empty');
    });

    act(() => {
      phaserToReact.emit('objectHover', { id: 'bookshelf', bounds: { x: 250, y: 118, width: 40, height: 72 } });
      phaserToReact.emit('objectClick', { id: 'bookshelf', bounds: { x: 250, y: 118, width: 40, height: 72 } });
    });

    fireEvent.click(screen.getByRole('button', { name: 'Inspect Bookshelf' }));
    // Re-open the menu after Inspect so Search is reachable the same way as in the real App.
    act(() => {
      phaserToReact.emit('objectClick', { id: 'bookshelf', bounds: { x: 250, y: 118, width: 40, height: 72 } });
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Search Bookshelf' }));

    expect(useGameStore.getState().state?.inventory).toContain('dragons-book');

    fireEvent.click(screen.getByRole('tab', { name: 'Inventory' }));
    const list = screen.getByRole('list', { name: 'Inventory' });
    const icon = list.querySelector('img[src*="dragons-book"]');
    expect(icon).toBeTruthy();

    fireEvent.click(within(list).getByRole('button', { name: 'Inspect' }));

    const view = screen.getByTestId('item-view');
    const picture = within(view).getByRole('img', { name: 'Dragons Book' });
    expect(picture.getAttribute('src')).toContain('dragons-book-picture.png');
    expect(within(view).getByTestId('item-description').textContent?.length).toBeGreaterThan(0);
    expect(within(view).getByText(/sleeping dragon/i)).toBeTruthy();

    fireEvent.click(within(view).getByRole('button', { name: 'Next' }));
    expect(within(view).getByText(/hidden door/i)).toBeTruthy();
  });
});
