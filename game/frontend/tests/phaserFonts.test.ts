// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const { createGameMock, loadFontsMock } = vi.hoisted(() => ({
  createGameMock: vi.fn(),
  loadFontsMock: vi.fn(),
}));

vi.mock('phaser', () => ({
  default: { AUTO: 0, Scale: { FIT: 3, CENTER_BOTH: 1 }, Game: class {}, Scene: class {} },
}));
vi.mock('../src/phaser/createGame', () => ({ createGame: createGameMock }));
vi.mock('../src/theme/loadFonts', () => ({ loadFonts: loadFontsMock }));

import { PhaserHost } from '../src/components/PhaserHost';
import { bodyTextStyle, displayTextStyle } from '../src/phaser/textStyles';

beforeAll(() => {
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
  createGameMock.mockReset();
  loadFontsMock.mockReset();
});

describe('Phaser text styles and font gating', () => {
  it('text styles: displayTextStyle uses Press Start 2P and bodyTextStyle uses a non-pixel family', () => {
    expect(displayTextStyle.fontFamily).toContain('Press Start 2P');
    expect(bodyTextStyle.fontFamily).not.toContain('VT323');
  });

  it('font gating: createGame is not called before loadFonts resolves and is called after', async () => {
    // Given loadFonts is a deferred promise and createGame returns a fake game
    let resolve!: () => void;
    loadFontsMock.mockReturnValue(new Promise<void>((r) => { resolve = r; }));
    createGameMock.mockReturnValue({ destroy: vi.fn(), scale: { setZoom: vi.fn(), refresh: vi.fn() } });

    // When PhaserHost mounts with a parent box (required RefObject)
    const box = document.createElement('div');
    document.body.appendChild(box);
    render(createElement(PhaserHost, { parent: { current: box } }));
    await Promise.resolve();

    // Then createGame has not been called yet
    expect(loadFontsMock).toHaveBeenCalled();
    expect(createGameMock).not.toHaveBeenCalled();

    // When loadFonts resolves
    resolve();
    await vi.waitFor(() => expect(createGameMock).toHaveBeenCalledTimes(1));
    expect(createGameMock.mock.calls[0][0]).toBe(box);
    box.remove();
  });
});
