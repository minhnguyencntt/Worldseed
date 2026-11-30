// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ configs: [] as unknown[], createGameMock: vi.fn() }));

vi.mock('phaser', () => ({
  default: {
    AUTO: 0,
    Scale: { FIT: 3, CENTER_BOTH: 1 },
    Scene: class {},
    Game: class {
      constructor(config: unknown) {
        h.configs.push(config);
      }
      destroy() {}
    },
  },
}));
vi.mock('../src/phaser/createGame', () => ({ createGame: h.createGameMock }));
vi.mock('../src/phaser/BootScene', () => ({ BootScene: class BootScene {} }));
vi.mock('../src/theme/loadFonts', () => ({ loadFonts: vi.fn(() => Promise.resolve()) }));
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });

import { GameLayout } from '../src/components/GameLayout';

afterEach(cleanup);

describe('PhaserHost and createGame', () => {
  it('createGame receives the game box element as parent and no zoom argument', async () => {
    // Given GameLayout with createGame mocked, when it mounts, then createGame gets the game-box and (parent, scenes) only.
    h.createGameMock.mockReset();
    h.createGameMock.mockReturnValue({ scale: { displaySize: { width: 0, height: 0 } }, destroy: vi.fn() });
    window.innerWidth = 375;
    window.innerHeight = 812;
    render(<GameLayout header={<div />} scene={<div />} story={<div />} />);
    await waitFor(() => expect(h.createGameMock).toHaveBeenCalled());
    const args = h.createGameMock.mock.calls[0];
    expect(args[0]).toBe(screen.getByTestId('game-box'));
    expect(args.length).toBeLessThanOrEqual(2);
  });

  it('createGame builds a Scale.FIT config with CENTER_BOTH, pixelArt and roundPixels', async () => {
    // Given the real createGame with Phaser mocked, when it is called with a parent, then the Game config fits and centres.
    const real = await vi.importActual<typeof import('../src/phaser/createGame')>('../src/phaser/createGame');
    const parent = document.createElement('div');
    real.createGame(parent, []);
    const config = h.configs[h.configs.length - 1] as {
      parent: unknown;
      pixelArt?: boolean;
      roundPixels?: boolean;
      scale: Record<string, unknown>;
    };
    expect(config.parent).toBe(parent);
    expect(config.scale).toMatchObject({ mode: 3, autoCenter: 1 });
    expect(config.scale).not.toHaveProperty('zoom');
    expect(config.pixelArt).toBe(true);
    expect(config.roundPixels).toBe(true);
  });
});
