// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { phaserToReact } from '../src/phaser/events';
import { useUiStore } from '../src/store/uiStore';

// In-memory stand-in for runtime/storage so the flow never touches localStorage.
let saved: unknown = null;
vi.mock('../src/runtime/storage', () => ({
  readSaved: () => saved,
  writeSaved: (state: unknown) => {
    saved = state;
    return true;
  },
}));

// The Phaser canvas host and the round API are replaced: the panel must render from real store state
// without a canvas or a network request. Only getCurrentRound is overridden; ApiError stays real.
// The real host publishes its canvas rect to the uiStore; ObjectOverlay renders nothing without it,
// so the stand-in publishes a fixed layout on mount, as the canvas would (see appObjectClick.test.tsx).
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
  const round: import('../src/api/client').Round = {
    id: 'round-1',
    number: 1,
    status: 'open',
    starts_at: '2026-01-01T00:00:00Z',
    ends_at: '2026-01-02T00:00:00Z',
  };
  return { ...actual, getCurrentRound: vi.fn(() => Promise.resolve(round)) };
});

// Phaser is replaced at every seam: the game factory, the scene class, and the
// 'phaser' module itself (config.ts loads it at import time, which crashes in jsdom).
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

import { useGameStore } from '../src/store/gameStore';

const px = (v: string) => parseFloat(v) || 0;

function setViewport(w: number, h: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: h });
}

function expectTouchTarget(el: HTMLElement, label: string) {
  const cs = getComputedStyle(el);
  expect(Math.max(px(cs.width), px(cs.minWidth)), `${label} width`).toBeGreaterThanOrEqual(44);
  expect(Math.max(px(cs.height), px(cs.minHeight)), `${label} height`).toBeGreaterThanOrEqual(44);
  expect(px(cs.fontSize), `${label} font size`).toBeGreaterThanOrEqual(16);
}

describe('App dragons book flow', () => {
  beforeEach(() => {
    saved = null;
    useUiStore.setState(useUiStore.getInitialState(), true);
  });
  afterEach(cleanup);

  it.each([[375, 812], [1440, 900]])('page controls, 44px targets and Close/Escape return to Inventory at %i x %i', (w, h) => {
    // Given the real App with the dragons book in the inventory
    setViewport(w, h);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'BEGIN' }));
    act(() => useGameStore.getState().setState((s) => ({ ...s, inventory: [...s.inventory, 'dragons-book'] })));
    fireEvent.click(screen.getByRole('tab', { name: 'Inventory' }));
    const list = () => screen.getByRole('list', { name: 'Inventory' });
    expect(list()).toBeTruthy();

    // When Inspect is pressed
    fireEvent.click(screen.getByRole('button', { name: /Inspect/ }));

    // Then the picture, name and description show, on page 1 of 2 with Back disabled
    const view = screen.getByTestId('item-view');
    expect(within(view).getByRole('img')).toBeTruthy();
    expect(within(view).getByText('Dragons Book')).toBeTruthy();
    expect(within(view).getByTestId('item-description').textContent?.length).toBeGreaterThan(0);
    expect(within(view).getByText('Page 1 of 2')).toBeTruthy();
    const back = within(view).getByRole('button', { name: 'Back' }) as HTMLButtonElement;
    const next = within(view).getByRole('button', { name: 'Next' }) as HTMLButtonElement;
    const close = within(view).getByRole('button', { name: 'Close' }) as HTMLButtonElement;
    expect(back.disabled).toBe(true);
    expect(next.disabled).toBe(false);

    // And the controls are 44px targets with 16px text and 8px gaps
    for (const [el, label] of [[next, 'Next'], [back, 'Back'], [close, 'Close']] as const) expectTouchTarget(el, label);
    const gap = px(getComputedStyle(back.parentElement as HTMLElement).gap);
    expect(gap).toBeGreaterThanOrEqual(8);

    // When Next is pressed, page 2 shows with Next disabled
    fireEvent.click(next);
    expect(within(view).getByText('Page 2 of 2')).toBeTruthy();
    expect(next.disabled).toBe(true);
    expect(back.disabled).toBe(false);

    // When Back is pressed, page 1 returns
    fireEvent.click(back);
    expect(within(view).getByText('Page 1 of 2')).toBeTruthy();

    // When Close is pressed, the Inventory list returns
    fireEvent.click(close);
    expect(screen.queryByTestId('item-view')).toBeNull();
    expect(list()).toBeTruthy();

    // And Escape also returns to the Inventory list
    fireEvent.click(screen.getByRole('button', { name: /Inspect/ }));
    expect(screen.getByTestId('item-view')).toBeTruthy();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(screen.queryByTestId('item-view')).toBeNull();
    expect(list()).toBeTruthy();
  });
});
