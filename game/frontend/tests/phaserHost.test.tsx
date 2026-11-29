import React from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type FakeGame = {
  destroy: ReturnType<typeof vi.fn>;
  scale: { refresh: ReturnType<typeof vi.fn>; setZoom: ReturnType<typeof vi.fn> };
};

const { fakes, createGameMock } = vi.hoisted(() => {
  const fakes: FakeGame[] = [];
  const createGameMock = vi.fn(() => {
    const fake: FakeGame = {
      destroy: vi.fn(),
      scale: { refresh: vi.fn(), setZoom: vi.fn() },
    };
    fakes.push(fake);
    return fake;
  });
  return { fakes, createGameMock };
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

// computeZoom is a spy that still runs the real implementation; the game sizes stay real.
vi.mock('../src/phaser/config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/phaser/config')>();
  return { ...actual, computeZoom: vi.fn(actual.computeZoom) };
});

import { PhaserHost } from '../src/components/PhaserHost';
import { GAME_HEIGHT, GAME_WIDTH, computeZoom } from '../src/phaser/config';
import { canvasRect } from '../src/components/canvasRect';
import { storyPanelPlacement } from '../src/layout/storyPanelPlacement';

// Same inputs PhaserHost derives from the window: no header overlay offset, and the
// story panel's expanded height is the sheet the canvas gives up at the bottom.
function expectedCanvasRect(viewportWidth: number, viewportHeight: number) {
  const placement = storyPanelPlacement(viewportWidth, viewportHeight);
  return canvasRect({
    viewportWidth,
    viewportHeight,
    headerHeight: 0,
    placement: placement.kind === 'docked' ? 'docked' : 'bottom-sheet',
    sheetHeight: placement.kind === 'docked' ? 0 : placement.expandedHeight,
  });
}

function stubWindowSize(width: number, height: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: width });
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: height });
}

function stubViewport(width: number, height: number, dpr: number) {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get: () => width,
  });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get: () => height,
  });
  Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: dpr });
}

function restoreViewport(
  saved: Array<[object, string, PropertyDescriptor | undefined]>,
) {
  for (const [target, key, descriptor] of saved) {
    if (descriptor) Object.defineProperty(target, key, descriptor);
    else delete (target as Record<string, unknown>)[key];
  }
}

function saveViewport() {
  return [
    [HTMLElement.prototype, 'clientWidth', Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')],
    [HTMLElement.prototype, 'clientHeight', Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')],
    [window, 'devicePixelRatio', Object.getOwnPropertyDescriptor(window, 'devicePixelRatio')],
  ] as Array<[object, string, PropertyDescriptor | undefined]>;
}

let resizeCallbacks: Array<() => void> = [];
const disconnectSpy = vi.fn();

class FakeResizeObserver {
  constructor(callback: () => void) {
    resizeCallbacks.push(callback);
  }
  observe() {}
  unobserve() {}
  disconnect() {
    disconnectSpy();
  }
}

describe('PhaserHost lifecycle', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    fakes.length = 0;
    createGameMock.mockClear();
    vi.mocked(computeZoom).mockClear();
    disconnectSpy.mockClear();
    resizeCallbacks = [];
  });

  it('keeps a single live game when StrictMode double-invokes the mount effect', () => {
    render(
      <React.StrictMode>
        <PhaserHost />
      </React.StrictMode>,
    );

    expect(fakes).toHaveLength(2);
    expect(fakes[0].destroy).toHaveBeenCalledWith(true);
    expect(fakes[fakes.length - 1].destroy).not.toHaveBeenCalled();
  });

  it('destroys the game exactly once when the host unmounts', () => {
    const { unmount } = render(<PhaserHost />);

    expect(fakes).toHaveLength(1);
    expect(fakes[0].destroy).not.toHaveBeenCalled();

    unmount();

    expect(fakes[0].destroy).toHaveBeenCalledTimes(1);
    expect(fakes[0].destroy).toHaveBeenCalledWith(true);
    expect(disconnectSpy).toHaveBeenCalled();
  });

  it('refreshes the Phaser scale when the container is resized', () => {
    render(<PhaserHost />);

    expect(resizeCallbacks).toHaveLength(1);
    resizeCallbacks[0]();

    expect(fakes[0].scale.refresh).toHaveBeenCalledTimes(1);
  });

  it('passes the container rectangle to computeZoom as one { width, height } argument', () => {
    const saved = saveViewport();
    try {
      stubViewport(1280, 800, 1);

      render(<PhaserHost />);

      expect(computeZoom).toHaveBeenCalledWith({ width: 1280, height: 800 });
      // Every call uses the rectangle signature: no dpr or other extra argument.
      for (const call of vi.mocked(computeZoom).mock.calls) {
        expect(call).toHaveLength(1);
      }
    } finally {
      restoreViewport(saved);
    }
  });

  it('gives createGame a finite zoom when computeZoom returns NaN', () => {
    const saved = saveViewport();
    try {
      stubViewport(1280, 800, 1);
      vi.mocked(computeZoom).mockReturnValueOnce(Number.NaN);

      render(<PhaserHost />);

      expect(createGameMock).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), 1);
    } finally {
      restoreViewport(saved);
    }
  });

  it('gives createGame the real min-ratio finite zoom for a 1280x800 container', () => {
    const saved = saveViewport();
    try {
      stubViewport(1280, 800, 1);

      render(<PhaserHost />);

      expect(createGameMock).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.anything(),
        Math.min(1280 / GAME_WIDTH, 800 / GAME_HEIGHT),
      );
    } finally {
      restoreViewport(saved);
    }
  });

  it('recomputes zoom and refreshes on resize and dpr change', () => {
    const saved = saveViewport();
    const listeners: Array<() => void> = [];
    const removeEventListener = vi.fn();
    const matchMediaSpy = vi.fn(() => ({
      addEventListener: (_type: string, listener: () => void) => listeners.push(listener),
      removeEventListener,
    }));
    try {
      stubViewport(1280, 720, 2);
      const first = render(<PhaserHost />);

      stubViewport(640, 720, 1);
      resizeCallbacks[0]();

      expect(fakes[0].scale.setZoom).toHaveBeenCalledWith(computeZoom({ width: 640, height: 720 }));
      expect(fakes[0].scale.refresh).toHaveBeenCalled();

      // Re-render with matchMedia available so the dpr listener gets armed.
      first.unmount();
      vi.stubGlobal('matchMedia', matchMediaSpy);
      render(<PhaserHost />);
      expect(listeners).toHaveLength(1);

      listeners[0]();

      expect(fakes[1].scale.setZoom).toHaveBeenCalledWith(computeZoom({ width: 640, height: 720 }));
      expect(fakes[1].scale.refresh).toHaveBeenCalled();

      cleanup();
      expect(removeEventListener).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
      restoreViewport(saved);
    }
  });

  it('sizes the container from canvasRect at 1280x800', () => {
    const saved = saveViewport();
    const savedWidth = Object.getOwnPropertyDescriptor(window, 'innerWidth');
    const savedHeight = Object.getOwnPropertyDescriptor(window, 'innerHeight');
    try {
      stubViewport(1280, 800, 1);
      stubWindowSize(1280, 800);
      const expected = expectedCanvasRect(1280, 800);

      const { getByTestId } = render(<PhaserHost />);
      const container = getByTestId('phaser-host') as HTMLElement;

      expect(container.style.width).toBe(`${expected.width}px`);
      expect(container.style.height).toBe(`${expected.height}px`);
    } finally {
      restoreViewport([
        [window, 'innerWidth', savedWidth],
        [window, 'innerHeight', savedHeight],
      ]);
      restoreViewport(saved);
    }
  });

  it('sizes the container from canvasRect at 375x812', () => {
    const saved = saveViewport();
    const savedWidth = Object.getOwnPropertyDescriptor(window, 'innerWidth');
    const savedHeight = Object.getOwnPropertyDescriptor(window, 'innerHeight');
    try {
      stubViewport(375, 812, 1);
      stubWindowSize(375, 812);
      const expected = expectedCanvasRect(375, 812);

      const { getByTestId } = render(<PhaserHost />);
      const container = getByTestId('phaser-host') as HTMLElement;

      expect(container.style.width).toBe(`${expected.width}px`);
      expect(container.style.height).toBe(`${expected.height}px`);
    } finally {
      restoreViewport([
        [window, 'innerWidth', savedWidth],
        [window, 'innerHeight', savedHeight],
      ]);
      restoreViewport(saved);
    }
  });

  it('recomputes the container size on window resize', () => {
    const saved = saveViewport();
    const savedWidth = Object.getOwnPropertyDescriptor(window, 'innerWidth');
    const savedHeight = Object.getOwnPropertyDescriptor(window, 'innerHeight');
    try {
      stubViewport(1280, 800, 1);
      stubWindowSize(1280, 800);

      const { getByTestId } = render(<PhaserHost />);
      const container = getByTestId('phaser-host') as HTMLElement;

      // Shrink the window, then fire the resize event the host listens for.
      stubWindowSize(375, 812);
      const expected = expectedCanvasRect(375, 812);
      act(() => {
        window.dispatchEvent(new Event('resize'));
      });

      expect(container.style.width).toBe(`${expected.width}px`);
      expect(container.style.height).toBe(`${expected.height}px`);
    } finally {
      restoreViewport([
        [window, 'innerWidth', savedWidth],
        [window, 'innerHeight', savedHeight],
      ]);
      restoreViewport(saved);
    }
  });

  it('removes the resize listener on unmount', () => {
    const addSpy = vi.spyOn(window, 'addEventListener');
    const removeSpy = vi.spyOn(window, 'removeEventListener');
    try {
      const { unmount } = render(<PhaserHost />);

      const added = addSpy.mock.calls.find(([type]) => type === 'resize');
      expect(added).toBeDefined();
      const resizeListener = added![1];

      unmount();

      expect(removeSpy).toHaveBeenCalledWith('resize', expect.any(Function));
      expect(removeSpy).toHaveBeenCalledWith('resize', resizeListener);
    } finally {
      addSpy.mockRestore();
      removeSpy.mockRestore();
    }
  });
});

vi.mock('../src/theme/loadFonts', () => ({ loadFonts: vi.fn(() => Promise.resolve()) }));
vi.mock('../src/components/ui/Frame', async () => {
  const { createElement } = await import('react');
  return {
    Frame: ({ children }: { children?: unknown }) => createElement('div', { 'data-testid': 'room-frame' }, children as never),
  };
});

describe('PhaserHost creates game once after loadFonts', () => {
  it('PhaserHost creates game once after loadFonts', async () => {
    const { render: r, waitFor: w, cleanup: c } = await import('@testing-library/react');
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
    createGameMock.mockClear();
    r(<PhaserHost />);
    await w(() => expect(createGameMock).toHaveBeenCalledTimes(1));
    c();
    vi.unstubAllGlobals();
  });
});
