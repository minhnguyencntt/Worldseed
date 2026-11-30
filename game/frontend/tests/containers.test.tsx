// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { phaserToReact } from '../src/phaser/events';
import { useUiStore } from '../src/store/uiStore';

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
  const round = { id: 'round-1', number: 1, status: 'open', starts_at: '2026-01-01T00:00:00Z', ends_at: '2026-01-02T00:00:00Z' };
  return { ...actual, getCurrentRound: vi.fn(() => Promise.resolve(round)) };
});
const { createGameMock } = vi.hoisted(() => ({
  createGameMock: vi.fn(() => ({ destroy: vi.fn(), scale: { setZoom: vi.fn(), refresh: vi.fn() } })),
}));
vi.mock('../src/phaser/createGame', () => ({ createGame: createGameMock }));
vi.mock('../src/phaser/BootScene', () => ({ BootScene: class BootScene {} }));
vi.mock('phaser', () => ({
  default: { AUTO: 0, Scale: { FIT: 3, CENTER_BOTH: 1 }, Game: class {}, Scene: class {} },
}));
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });

import { useGameStore } from '../src/store/gameStore';

const px = (v: string) => parseFloat(v) || 0;
const BOUNDS = { x: 90, y: 35, width: 64, height: 48 };

function setViewport(w: number, h: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: h });
}
function begin() {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'BEGIN' }));
}
function click(id: string) {
  act(() => phaserToReact.emit('objectClick', { id, bounds: BOUNDS }));
}
function openShelf() {
  click('bookshelf');
  fireEvent.click(screen.getByRole('button', { name: 'Look inside Bookshelf' }));
  return screen.getByRole('dialog');
}

describe('App containers, Take and old flows', () => {
  beforeEach(() => {
    saved = null;
    useUiStore.setState(useUiStore.getInitialState(), true);
  });
  afterEach(cleanup);

  it.each([[375, 812], [1440, 900]])('take item at %i x %i', (w, h) => {
    // Given the real App with the bookshelf opened via Look inside
    setViewport(w, h);
    begin();
    const panel = openShelf();
    const takes = within(panel).getAllByRole('button', { name: /Take/ });
    expect(takes.length).toBeGreaterThan(0);
    // Then each Take is at least 44x44 with an 8px gap
    for (const t of takes) {
      const cs = getComputedStyle(t);
      expect(Math.max(px(cs.width), px(cs.minWidth))).toBeGreaterThanOrEqual(44);
      expect(Math.max(px(cs.height), px(cs.minHeight))).toBeGreaterThanOrEqual(44);
    }
    expect(px(getComputedStyle(takes[0].parentElement as HTMLElement).gap)).toBeGreaterThanOrEqual(8);
    const rowsBefore = takes.length;

    // When Take is pressed on the Dragons Book row
    const take = within(panel).getByRole('button', { name: /Take.*Dragons Book/i });
    fireEvent.click(take);

    // Then the Inventory lists it and the row is gone
    expect(within(screen.getByRole('dialog')).queryByRole('button', { name: /Take.*Dragons Book/i })).toBeNull();
    expect(within(screen.getByRole('dialog')).queryAllByRole('button', { name: /Take/ })).toHaveLength(rowsBefore - 1);
    expect(useGameStore.getState().state!.inventory).toContain('dragons-book');
    fireEvent.click(screen.getByRole('tab', { name: 'Inventory' }));
    expect(within(screen.getByRole('list', { name: 'Inventory' })).getByText('Dragons Book')).toBeTruthy();
  });

  it.each([[375, 812], [1440, 900]])('Escape and Close close the panel at %i x %i', (w, h) => {
    setViewport(w, h);
    begin();
    openShelf();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();

    click('bookshelf');
    fireEvent.click(screen.getByRole('button', { name: 'Look inside Bookshelf' }));
    const close = within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' });
    expect(Math.max(px(getComputedStyle(close).width), px(getComputedStyle(close).minWidth))).toBeGreaterThanOrEqual(44);
    fireEvent.click(close);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Look inside is offered on all five containers', () => {
    setViewport(375, 812);
    begin();
    for (const [id, name] of [['bookshelf', 'Bookshelf'], ['desk', 'Desk'], ['toy-chest', 'Toy chest'], ['wardrobe', 'Wardrobe'], ['backpack', 'Backpack']]) {
      click(id);
      expect(screen.getByRole('button', { name: `Look inside ${name}` })).toBeInTheDocument();
    }
  });

  it('old key under the pillow opens the door', () => {
    setViewport(375, 812);
    begin();
    click('bed');
    fireEvent.click(screen.getByRole('button', { name: 'Search Bed' }));
    expect(useGameStore.getState().state!.inventory).toContain('old-key');
    click('door');
    fireEvent.click(screen.getByRole('button', { name: 'Leave Door' }));
    expect(useGameStore.getState().state!.flags.door_unlocked).toBe(true);
  });

  it('searching the bookshelf opens the secret door', () => {
    setViewport(375, 812);
    begin();
    click('bookshelf');
    fireEvent.click(screen.getByRole('button', { name: 'Search Bookshelf' }));
    expect(useGameStore.getState().state!.flags.secret_door_open).toBe(true);
  });
});
