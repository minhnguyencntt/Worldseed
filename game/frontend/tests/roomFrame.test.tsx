// @vitest-environment jsdom
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { PhaserHost } from '../src/components/PhaserHost';

const { createGameMock } = vi.hoisted(() => ({ createGameMock: vi.fn() }));

vi.mock('../src/phaser/createGame', () => ({ createGame: createGameMock }));
vi.mock('phaser', () => ({
  default: {
    AUTO: 0,
    Scale: { FIT: 3, CENTER_BOTH: 1 },
    Game: class {},
    Scene: class {},
  },
}));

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

afterAll(() => {
  vi.unstubAllGlobals();
});

afterEach(cleanup);

describe('room frame', () => {
  it('PhaserHost renders the canvas parent inside the room frame', async () => {
    createGameMock.mockReset();
    createGameMock.mockImplementation(() => ({
      destroy: vi.fn(),
      scale: { setZoom: vi.fn(), refresh: vi.fn() },
    }));

    const { container } = render(<PhaserHost />);

    await waitFor(() => expect(createGameMock).toHaveBeenCalled());
    const parent = createGameMock.mock.calls[0][0] as HTMLElement;
    const frame = container.querySelector('[data-room-frame]');
    expect(frame).not.toBeNull();
    expect(frame!.contains(parent)).toBe(true);
  });
});
