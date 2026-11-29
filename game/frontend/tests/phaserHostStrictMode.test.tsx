import { createElement, StrictMode } from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type FakeGame = {
  destroy: ReturnType<typeof vi.fn>;
  scale: { refresh: ReturnType<typeof vi.fn>; setZoom: ReturnType<typeof vi.fn> };
};

// createGame is mocked: each call returns a fake game whose destroy is a spy, and the fakes are kept in order.
const { games, createGameMock } = vi.hoisted(() => {
  const games: FakeGame[] = [];
  const createGameMock = vi.fn(() => {
    const game: FakeGame = {
      destroy: vi.fn(),
      scale: { refresh: vi.fn(), setZoom: vi.fn() },
    };
    games.push(game);
    return game;
  });
  return { games, createGameMock };
});

vi.mock('../src/phaser/createGame', () => ({ createGame: createGameMock }));

// config.ts imports Phaser at module load; jsdom has no canvas, so stub it.
vi.mock('phaser', () => ({
  default: {
    AUTO: 0,
    Scale: { FIT: 3, CENTER_BOTH: 1 },
    Game: class {},
    Scene: class {},
  },
}));

import { PhaserHost } from '../src/components/PhaserHost';

describe('PhaserHost under React.StrictMode', () => {
  beforeEach(() => {
    games.length = 0;
    createGameMock.mockClear();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('double mount leaves one live game', () => {
    // Given PhaserHost rendered inside React.StrictMode, which mounts, unmounts and mounts the effect again
    // When the host mounts
    render(createElement(StrictMode, null, createElement(PhaserHost)));

    // Then two games were created in total, the first one is destroyed and exactly one created game is still live
    expect(createGameMock).toHaveBeenCalledTimes(2);
    const live = games.filter((game) => game.destroy.mock.calls.length === 0);
    expect(live).toHaveLength(1);
    expect(live[0]).toBe(games[1]);
    expect(games[0].destroy).toHaveBeenCalledWith(true);
  });
});

vi.mock('../src/theme/loadFonts', () => ({ loadFonts: vi.fn(() => Promise.resolve()) }));
vi.mock('../src/components/ui/Frame', async () => {
  const { createElement } = await import('react');
  return {
    Frame: ({ children }: { children?: unknown }) => createElement('div', { 'data-testid': 'room-frame' }, children as never),
  };
});

describe('PhaserHost under StrictMode with loadFonts', () => {
  it('StrictMode double mount calls createGame once live', async () => {
    const { waitFor } = await import('@testing-library/react');
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
    games.length = 0;
    createGameMock.mockClear();
    render(createElement(StrictMode, null, createElement(PhaserHost)));
    await waitFor(() => expect(createGameMock).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(createGameMock).toHaveBeenCalledTimes(1);
    expect(games.filter((g) => g.destroy.mock.calls.length === 0)).toHaveLength(1);
  });
});
