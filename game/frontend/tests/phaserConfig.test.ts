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
import { GAME_HEIGHT, GAME_WIDTH, buildGameConfig, computeZoom } from '../src/phaser/config';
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

  it('computes a whole-number zoom for a large viewport', () => {
    expect(computeZoom({ width: 1000, height: 600 })).toBe(2);
  });

  it('computes a zoom of 1 for a tiny viewport', () => {
    expect(computeZoom({ width: 10, height: 10 })).toBe(1);
  });

  it('buildGameConfig(zoom) uses the whole number computeZoom returns for 960x540', () => {
    const zoom = computeZoom({ width: 960, height: 540 });
    expect(zoom).toBe(2);
    const config = buildGameConfig(document.createElement('div'), [], zoom);
    expect(config.scale).toMatchObject({ zoom: 2 });
    expect(Number.isInteger((config.scale as { zoom: number }).zoom)).toBe(true);
  });

  it('Given createGame arguments, when buildGameConfig runs, then scale.mode is Phaser.Scale.FIT and autoCenter is Phaser.Scale.CENTER_BOTH', () => {
    const config = buildGameConfig(document.createElement('div'), []);

    expect(config.scale?.mode).toBe(Phaser.Scale.FIT);
    expect(config.scale?.autoCenter).toBe(Phaser.Scale.CENTER_BOTH);
  });

  it('buildGameConfig sets scale.zoom and defaults to 1', () => {
    const zoomed = buildGameConfig(document.createElement('div'), [], 3);
    expect(zoomed.scale).toMatchObject({ zoom: 3 });

    const defaulted = buildGameConfig(document.createElement('div'), []);
    expect(defaulted.scale).toMatchObject({ zoom: 1 });
  });

  it('createGame forwards zoom to the Phaser.Game config', () => {
    createGame(document.createElement('div'), [], 2);

    expect((captured.config as { scale: { zoom: number } }).scale.zoom).toBe(2);
  });
});
