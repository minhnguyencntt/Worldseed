import { describe, expect, it, vi } from 'vitest';

const captured = vi.hoisted(() => ({ config: undefined as unknown }));

vi.mock('phaser', () => ({
  default: {
    AUTO: 0,
    Scale: { FIT: 3, CENTER_BOTH: 1 },
    Game: class {
      constructor(config: unknown) {
        captured.config = config;
      }
    },
    Scene: class {},
  },
}));

import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH, buildGameConfig } from '../src/phaser/config';
import { createGame } from '../src/phaser/createGame';

describe('Phaser game config', () => {
  it('builds a pixel-art config with rounded pixels and FIT scaling', () => {
    const config = buildGameConfig(document.createElement('div'), []);

    expect(config.render).toMatchObject({ pixelArt: true, roundPixels: true });
    expect(config.scale).toMatchObject({ mode: 3 });
  });

  it('uses the 480x270 native resolution', () => {
    expect(GAME_WIDTH).toBe(480);
    expect(GAME_HEIGHT).toBe(270);

    const config = buildGameConfig(document.createElement('div'), []);
    expect(config).toMatchObject({ width: 480, height: 270 });
  });

  it('Given createGame arguments, when buildGameConfig runs, then scale.mode is Phaser.Scale.FIT and autoCenter is Phaser.Scale.CENTER_BOTH', () => {
    const config = buildGameConfig(document.createElement('div'), []);

    expect(config.scale?.mode).toBe(Phaser.Scale.FIT);
    expect(config.scale?.autoCenter).toBe(Phaser.Scale.CENTER_BOTH);
  });

  it('createGame passes the parent and no zoom to the Phaser.Game config', () => {
    const parent = document.createElement('div');
    createGame(parent, []);

    const config = captured.config as { parent: unknown; scale: Record<string, unknown> };
    expect(config.parent).toBe(parent);
    expect(config.scale).not.toHaveProperty('zoom');
  });
});
