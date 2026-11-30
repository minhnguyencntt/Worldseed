import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The sprite player is a DOM-free frame stepper: createSpritePlayer(data, onFrame).
// It starts on creation, calls onFrame(index) whenever the shown frame changes,
// exposes the current frame as `player.frame`, and `player.destroy()` cleans up.

type ChangeHandler = (event: { matches: boolean }) => void;

function installMatchMedia(initialReduce: boolean) {
  const handlers = new Set<ChangeHandler>();
  const mql = {
    matches: initialReduce,
    media: '(prefers-reduced-motion: reduce)',
    addEventListener: (type: string, h: ChangeHandler) => {
      if (type === 'change') handlers.add(h);
    },
    removeEventListener: (type: string, h: ChangeHandler) => {
      if (type === 'change') handlers.delete(h);
    },
    addListener: (h: ChangeHandler) => handlers.add(h),
    removeListener: (h: ChangeHandler) => handlers.delete(h),
  };
  vi.stubGlobal('window', { matchMedia: vi.fn(() => mql) });
  return {
    setReduce(value: boolean) {
      mql.matches = value;
      for (const h of [...handlers]) h({ matches: value });
    },
  };
}

const DATA = { frameWidth: 32, frameHeight: 48, frameCount: 4, fps: 10 };
const STEP = 1000 / DATA.fps;

async function load() {
  vi.resetModules();
  return import('./Sprite');
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('sprite player, motion allowed', () => {
  it('starts on frame 0', async () => {
    installMatchMedia(false);
    const { createSpritePlayer } = await load();
    const player = createSpritePlayer(DATA, () => {});
    expect(player.frame).toBe(0);
    player.destroy();
  });

  it('steps through every frame in order at the given fps', async () => {
    installMatchMedia(false);
    const { createSpritePlayer } = await load();
    const seen: number[] = [];
    const player = createSpritePlayer(DATA, (f: number) => seen.push(f));

    vi.advanceTimersByTime(STEP * 3);
    expect(seen).toEqual([1, 2, 3]);
    expect(player.frame).toBe(3);
    player.destroy();
  });

  it('does not advance before one frame time has passed', async () => {
    installMatchMedia(false);
    const { createSpritePlayer } = await load();
    const player = createSpritePlayer(DATA, () => {});
    vi.advanceTimersByTime(STEP - 1);
    expect(player.frame).toBe(0);
    player.destroy();
  });

  it('loops back to frame 0 after the last frame, again and again', async () => {
    installMatchMedia(false);
    const { createSpritePlayer } = await load();
    const seen: number[] = [];
    const player = createSpritePlayer(DATA, (f: number) => seen.push(f));

    vi.advanceTimersByTime(STEP * 9);
    expect(seen).toEqual([1, 2, 3, 0, 1, 2, 3, 0, 1]);
    expect(player.frame).toBe(1);
    player.destroy();
  });

  it('uses the fps from the frame data', async () => {
    installMatchMedia(false);
    const { createSpritePlayer } = await load();
    const player = createSpritePlayer({ ...DATA, fps: 2 }, () => {});
    vi.advanceTimersByTime(499);
    expect(player.frame).toBe(0);
    vi.advanceTimersByTime(1);
    expect(player.frame).toBe(1);
    player.destroy();
  });

  it('stays on frame 0 for a single-frame sheet', async () => {
    installMatchMedia(false);
    const { createSpritePlayer } = await load();
    const player = createSpritePlayer({ ...DATA, frameCount: 1 }, () => {});
    vi.advanceTimersByTime(STEP * 5);
    expect(player.frame).toBe(0);
    player.destroy();
  });
});

describe('sprite player, reduced motion', () => {
  it('stays on frame 0 and never steps', async () => {
    installMatchMedia(true);
    const { createSpritePlayer } = await load();
    const onFrame = vi.fn();
    const player = createSpritePlayer(DATA, onFrame);

    vi.advanceTimersByTime(STEP * 20);
    expect(player.frame).toBe(0);
    expect(onFrame).not.toHaveBeenCalledWith(1);
    expect(onFrame).not.toHaveBeenCalledWith(2);
    expect(onFrame).not.toHaveBeenCalledWith(3);
    player.destroy();
  });

  it('rests on frame 0 live when the preference turns on mid-play', async () => {
    const media = installMatchMedia(false);
    const { createSpritePlayer } = await load();
    const player = createSpritePlayer(DATA, () => {});
    vi.advanceTimersByTime(STEP * 2);
    expect(player.frame).toBe(2);

    media.setReduce(true);
    expect(player.frame).toBe(0);
    vi.advanceTimersByTime(STEP * 10);
    expect(player.frame).toBe(0);
    player.destroy();
  });

  it('plays again when the preference turns off', async () => {
    const media = installMatchMedia(true);
    const { createSpritePlayer } = await load();
    const player = createSpritePlayer(DATA, () => {});
    vi.advanceTimersByTime(STEP * 3);
    expect(player.frame).toBe(0);

    media.setReduce(false);
    vi.advanceTimersByTime(STEP * 2);
    expect(player.frame).toBe(2);
    player.destroy();
  });
});

describe('sprite player, cleanup', () => {
  it('clears its timer on destroy', async () => {
    installMatchMedia(false);
    const { createSpritePlayer } = await load();
    const onFrame = vi.fn();
    const player = createSpritePlayer(DATA, onFrame);
    player.destroy();

    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(STEP * 10);
    expect(onFrame).not.toHaveBeenCalled();
  });

  it('ignores preference changes after destroy', async () => {
    const media = installMatchMedia(true);
    const { createSpritePlayer } = await load();
    const onFrame = vi.fn();
    const player = createSpritePlayer(DATA, onFrame);
    player.destroy();

    media.setReduce(false);
    vi.advanceTimersByTime(STEP * 10);
    expect(onFrame).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('can be destroyed twice without throwing', async () => {
    installMatchMedia(false);
    const { createSpritePlayer } = await load();
    const player = createSpritePlayer(DATA, () => {});
    player.destroy();
    expect(() => player.destroy()).not.toThrow();
  });
});
