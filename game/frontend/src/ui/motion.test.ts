import { afterEach, describe, expect, it, vi } from 'vitest';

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
    // legacy API, in case the module uses it
    addListener: (h: ChangeHandler) => handlers.add(h),
    removeListener: (h: ChangeHandler) => handlers.delete(h),
  };
  const matchMedia = vi.fn((query: string) => {
    expect(query).toBe('(prefers-reduced-motion: reduce)');
    return mql;
  });
  vi.stubGlobal('window', { matchMedia });
  return {
    setReduce(value: boolean) {
      mql.matches = value;
      for (const h of [...handlers]) h({ matches: value });
    },
  };
}

async function loadMotion() {
  vi.resetModules();
  return import('./motion');
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('motion helper', () => {
  it('says no when reduced motion is preferred', async () => {
    installMatchMedia(true);
    const motion = await loadMotion();
    expect(motion.isAnimationAllowed()).toBe(false);
  });

  it('says yes when reduced motion is not preferred', async () => {
    installMatchMedia(false);
    const motion = await loadMotion();
    expect(motion.isAnimationAllowed()).toBe(true);
  });

  it('says yes when matchMedia does not exist', async () => {
    vi.stubGlobal('window', {});
    const motion = await loadMotion();
    expect(motion.isAnimationAllowed()).toBe(true);
    expect(() => motion.subscribe(() => {})()).not.toThrow();
  });

  it('updates the answer before calling listeners when the preference changes', async () => {
    const media = installMatchMedia(false);
    const motion = await loadMotion();
    const seen: boolean[] = [];
    const listener = vi.fn(() => seen.push(motion.isAnimationAllowed()));
    motion.subscribe(listener);

    media.setReduce(true);
    expect(motion.isAnimationAllowed()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(seen).toEqual([false]);

    media.setReduce(false);
    expect(motion.isAnimationAllowed()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(seen).toEqual([false, true]);
  });

  it('calls every subscribed listener', async () => {
    const media = installMatchMedia(false);
    const motion = await loadMotion();
    const a = vi.fn();
    const b = vi.fn();
    motion.subscribe(a);
    motion.subscribe(b);
    media.setReduce(true);
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it('stops calling a listener after unsubscribe', async () => {
    const media = installMatchMedia(false);
    const motion = await loadMotion();
    const kept = vi.fn();
    const removed = vi.fn();
    motion.subscribe(kept);
    const unsubscribe = motion.subscribe(removed);

    media.setReduce(true);
    expect(removed).toHaveBeenCalledTimes(1);

    unsubscribe();
    media.setReduce(false);
    expect(removed).toHaveBeenCalledTimes(1);
    expect(kept).toHaveBeenCalledTimes(2);
    expect(motion.isAnimationAllowed()).toBe(true);
  });
});
