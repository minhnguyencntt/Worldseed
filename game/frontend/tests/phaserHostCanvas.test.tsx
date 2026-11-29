// @vitest-environment jsdom
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const gameCtor = vi.fn();
vi.mock('phaser', () => {
  class Game {
    scale = { setZoom: vi.fn(), refresh: vi.fn() };
    constructor(config: unknown) {
      gameCtor(config);
    }
    destroy() {}
  }
  return {
    default: { Game, AUTO: 0, Scale: { FIT: 3, CENTER_BOTH: 1 } },
  };
});
vi.mock('../src/theme/loadFonts', () => ({ loadFonts: vi.fn(() => Promise.resolve()) }));

import { PhaserHost } from '../src/components/PhaserHost';
import { canvasRect, HEADER_HEIGHT, sheetHeightFor } from '../src/components/canvasRect';

afterEach(() => {
  cleanup();
  gameCtor.mockClear();
});

describe('PhaserHost canvas', () => {
  it('PhaserHost sizes the canvas to canvasRect with no blur', async () => {
    // Given 375x812 and Phaser's Game constructor stubbed,
    // when PhaserHost renders and creates the game,
    // then the canvas CSS size equals canvasRect, image-rendering is pixelated and the config has pixelArt true.
    window.innerWidth = 375;
    window.innerHeight = 812;
    const { container } = render(<PhaserHost />);
    await waitFor(() => expect(gameCtor).toHaveBeenCalled());

    const rect = canvasRect({
      viewportWidth: 375,
      viewportHeight: 812,
      headerHeight: HEADER_HEIGHT,
      placement: 'bottom-sheet',
      sheetHeight: sheetHeightFor(375, 812),
    });
    const config = gameCtor.mock.calls[0][0] as { render?: { pixelArt?: boolean }; pixelArt?: boolean };
    expect(config.render?.pixelArt ?? config.pixelArt).toBe(true);

    // The stubbed Game creates no canvas, so the host's canvas element is the one the real engine would append.
    const host = container.querySelector('[data-testid="room-frame"] > div') as HTMLElement;
    let canvas = host.querySelector('canvas') as HTMLCanvasElement | null;
    if (!canvas) {
      canvas = document.createElement('canvas');
      host.appendChild(canvas);
    }
    const cssRule = getComputedStyle(canvas).imageRendering || canvas.style.imageRendering;
    expect(host.style.width || canvas.style.width, 'canvas CSS width').toBe(`${rect.width}px`);
    expect(host.style.height || canvas.style.height, 'canvas CSS height').toBe(`${rect.height}px`);
    expect(cssRule).toBe('pixelated');
  });
});
