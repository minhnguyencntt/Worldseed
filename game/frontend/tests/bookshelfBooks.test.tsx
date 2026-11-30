// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolve } from 'node:path';
import App from '../src/App';
import { phaserToReact } from '../src/phaser/events';
import { useUiStore } from '../src/store/uiStore';
import { loadWorld } from '@game/content/loader';
import { roundFixture } from './fixtures/api';
import { installFakeAudio, removeFakeAudio } from './helpers/fakeAudio';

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
  const { roundFixture } = await import('./fixtures/api');
  return { ...actual, getCurrentRound: vi.fn(() => Promise.resolve(roundFixture)) };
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

const px = (v: string) => parseFloat(v) || 0;
const BOUNDS = { x: 250, y: 118, width: 40, height: 72 };
void roundFixture;

const world = loadWorld(resolve(__dirname, '../../src/content/worlds/the-boys-room')) as any;
const shelf = world.containers.find((c: any) => c.id === 'bookshelf');
const books = shelf.items.map((id: string) => world.items.find((i: any) => i.id === id));
const extraBooks = books.filter((b: any) => b.id !== 'dragons-book');

function setViewport(w: number, h: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: h });
}
function openShelf() {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'BEGIN' }));
  act(() => phaserToReact.emit('objectClick', { id: 'bookshelf', bounds: BOUNDS }));
  fireEvent.click(screen.getByRole('button', { name: 'Look inside Bookshelf' }));
  return screen.getByRole('dialog');
}

describe('bookshelf Look inside at phone and desktop', () => {
  beforeEach(() => {
    saved = null;
    installFakeAudio();
    useUiStore.setState(useUiStore.getInitialState(), true);
  });
  afterEach(() => {
    cleanup();
    removeFakeAudio();
  });

  it.each([[375, 812], [1440, 900]])('lists three books with Take controls at %i x %i', (w, h) => {
    // Given the real App with Look inside pressed on the bookshelf
    setViewport(w, h);
    const panel = openShelf();
    // Then the panel shows all three book names
    expect(books).toHaveLength(3);
    for (const b of books) expect(within(panel).getByText(b.name)).toBeTruthy();
    // And each Take control is at least 44x44 with an 8px gap between neighbours
    const takes = within(panel).getAllByRole('button', { name: /Take/ });
    expect(takes).toHaveLength(3);
    for (const t of takes) {
      const cs = getComputedStyle(t);
      expect(Math.max(px(cs.width), px(cs.minWidth))).toBeGreaterThanOrEqual(44);
      expect(Math.max(px(cs.height), px(cs.minHeight))).toBeGreaterThanOrEqual(44);
    }
    expect(px(getComputedStyle(takes[0].parentElement as HTMLElement).gap)).toBeGreaterThanOrEqual(8);
  });

  it('reading a new book shows its two pages in order', () => {
    // Given a new book taken from the bookshelf
    setViewport(375, 812);
    const panel = openShelf();
    const book = extraBooks[0];
    fireEvent.click(within(panel).getByRole('button', { name: new RegExp(`Take.*${book.name}`, 'i') }));
    // When opened from the Inventory through Inspect
    fireEvent.click(screen.getByRole('tab', { name: 'Inventory' }));
    const row = within(screen.getByRole('list', { name: 'Inventory' })).getByText(book.name).closest('li') as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: /Inspect/ }));
    const view = screen.getByTestId('item-view');
    // Then page 1 shows first
    expect(within(view).getByText('Page 1 of 2')).toBeTruthy();
    expect(within(view).getByText(book.pages[0])).toBeTruthy();
    // And page 2 shows after Next
    fireEvent.click(within(view).getByRole('button', { name: 'Next' }));
    expect(within(view).getByText('Page 2 of 2')).toBeTruthy();
    expect(within(view).getByText(book.pages[1])).toBeTruthy();
  });
});
