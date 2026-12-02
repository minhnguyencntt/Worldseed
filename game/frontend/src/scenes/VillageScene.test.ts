import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { villageRoom } from '../room/rooms/villageRoom';

vi.mock('phaser', () => {
  class Scene {
    sys: { settings: { key: string } };
    constructor(config?: string | { key: string }) {
      const key = typeof config === 'string' ? config : (config?.key ?? '');
      this.sys = { settings: { key } };
    }
  }
  const Phaser = {
    Scene,
    Scenes: { Events: { SHUTDOWN: 'shutdown', DESTROY: 'destroy' } },
    Scale: { Events: { RESIZE: 'resize' } },
    Math: { Clamp: (v: number, a: number, b: number) => Math.min(Math.max(v, a), b) },
  };
  return { default: Phaser, ...Phaser };
});

const EFFECT_KEYS = ['village-snow', 'village-flags', 'village-cocoa-steam'];
const RETURN_POINT = villageRoom.objects.find((o) => o.id === 'winter-gate')!.position;

function makeStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
  };
}

function chain(extra: Record<string, unknown> = {}): any {
  const target: any = { ...extra };
  return new Proxy(target, {
    get(t, prop: string) {
      if (prop in t) return t[prop];
      if (prop === 'destroy') return () => {};
      return () => new Proxy(t, this as ProxyHandler<any>);
    },
    set(t, prop: string, value) {
      t[prop] = value;
      return true;
    },
  });
}

async function makeScene(hooks: Record<string, (...a: any[]) => void>) {
  vi.resetModules();
  const mod = await import('./VillageScene');
  const scene: any = new mod.VillageScene();
  const created = new Set<string>();
  const animConfigs: any[] = [];
  const sprites: any[] = [];
  const handlers: Record<string, (...a: any[]) => void> = {};
  const registry = new Map<string, unknown>([[mod.VILLAGE_HOOKS_KEY, hooks]]);
  Object.assign(scene, {
    load: {
      image: () => {},
      spritesheet: () => {},
    },
    add: {
      image: () => chain(),
      sprite: (x: number, y: number, key: string, frame?: number) => {
        const s = chain({
          x,
          y,
          key,
          frameArg: frame,
          played: [] as string[],
          play: (k: string) => {
            if (!created.has(k)) throw new Error(`Missing animation: ${k}`);
            s.played.push(k);
          },
        });
        sprites.push(s);
        return s;
      },
    },
    anims: {
      create: (c: any) => {
        created.add(c.key);
        animConfigs.push(c);
      },
      exists: (k: string) => created.has(k),
      generateFrameNumbers: (_k: string, r: any) => ({ range: r }),
    },
    cameras: { main: chain({ getWorldPoint: (x: number, y: number) => ({ x, y }) }) },
    scale: {
      on: () => {},
      off: () => {},
      gameSize: { width: 640, height: 360 },
      updateBounds: () => {},
    },
    events: {
      on: () => {},
      once: () => {},
      off: () => {},
    },
    input: {
      on: (ev: string, fn: any) => {
        handlers[ev] = fn;
      },
      off: () => {},
      keyboard: { on: () => {}, off: () => {} },
    },
    game: {
      registry: { get: (k: string) => registry.get(k), set: (k: string, v: unknown) => void registry.set(k, v) },
      canvas: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 360 }) },
    },
  });
  const tap = (x: number, y: number) => handlers.pointerdown({ worldX: x, worldY: y });
  const boy = () => sprites.find((s) => /boy/.test(String(s.key)));
  const effects = () => sprites.filter((s) => EFFECT_KEYS.includes(s.key));
  /** Runs the scene's update loop until the boy stops walking, recording where he stands each frame. */
  const settle = (frames = 600) => {
    const path: { x: number; y: number }[] = [];
    for (let i = 0; i < frames; i++) {
      scene.update(0, 50);
      const b = boy();
      path.push({ x: b.x, y: b.y });
    }
    return path;
  };
  return { scene, mod, tap, sprites, animConfigs, boy, effects, settle };
}

function setMotion(reduce: boolean) {
  const mql = { matches: reduce, addEventListener: () => {}, removeEventListener: () => {} };
  const matchMedia = vi.fn(() => mql);
  const storage = makeStorage();
  vi.stubGlobal('window', { matchMedia, localStorage: storage });
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('matchMedia', matchMedia);
}

/** True when a point lies strictly inside one of the village room's blocked areas. */
function insideBlocked(p: { x: number; y: number }) {
  return villageRoom.blocked.some(
    (r) => p.x > r.x && p.x < r.x + r.width && p.y > r.y && p.y < r.y + r.height,
  );
}

beforeEach(() => {
  setMotion(false);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('VillageScene return point', () => {
  it('walks the boy to the winter gate and then fires onReturn once', async () => {
    const returns: unknown[] = [];
    const { scene, tap, boy, settle } = await makeScene({ onReturn: () => void returns.push(1) });
    scene.create();
    tap(RETURN_POINT.x, RETURN_POINT.y);
    scene.update(0, 50);
    expect(returns).toHaveLength(0);
    settle();
    expect(returns).toHaveLength(1);
    expect(Math.hypot(boy().x - RETURN_POINT.x, boy().y - RETURN_POINT.y)).toBeLessThan(10);
  });

  it('has the boy at the gate when onReturn fires, not before', async () => {
    let atReturn: { x: number; y: number } | null = null;
    const { scene, tap, boy, settle } = await makeScene({
      onReturn: () => {
        atReturn = { x: boy().x, y: boy().y };
      },
    });
    scene.create();
    tap(RETURN_POINT.x, RETURN_POINT.y);
    settle();
    expect(atReturn).not.toBeNull();
    expect(Math.hypot(atReturn!.x - RETURN_POINT.x, atReturn!.y - RETURN_POINT.y)).toBeLessThan(10);
  });

  it('fires onReturn once per tap when the boy already stands at the gate (five taps)', async () => {
    const returns: unknown[] = [];
    const { scene, tap, settle } = await makeScene({ onReturn: () => void returns.push(1) });
    scene.create();
    for (let i = 1; i <= 5; i++) {
      tap(RETURN_POINT.x, RETURN_POINT.y);
      settle();
      expect(returns).toHaveLength(i);
    }
  });

  it('does not fire onReturn for an ordinary tap on the village ground', async () => {
    const returns: unknown[] = [];
    const { scene, tap, settle } = await makeScene({ onReturn: () => void returns.push(1) });
    scene.create();
    tap(160, 120);
    settle();
    expect(returns).toEqual([]);
  });

  it('tapping elsewhere mid-walk cancels the return', async () => {
    const returns: unknown[] = [];
    const { scene, tap, settle } = await makeScene({ onReturn: () => void returns.push(1) });
    scene.create();
    tap(RETURN_POINT.x, RETURN_POINT.y);
    for (let i = 0; i < 3; i++) scene.update(0, 50);
    tap(60, 120);
    settle();
    expect(returns).toEqual([]);
  });

  it('walks around the houses and the well rather than through them', async () => {
    const { scene, tap, settle } = await makeScene({ onReturn: () => {} });
    scene.create();
    tap(RETURN_POINT.x, RETURN_POINT.y);
    const path = settle();
    expect(path.some((p) => insideBlocked(p))).toBe(false);
  });

  it('does not fire onReturn when no hooks are registered', async () => {
    const { scene, tap, settle } = await makeScene({});
    scene.create();
    tap(RETURN_POINT.x, RETURN_POINT.y);
    expect(() => settle()).not.toThrow();
  });
});

// Contract (shop stalls): the two shop cottages on either side of the square are the stalls. A tap
// on one of them calls the onStall hook (the shop opens); ordinary ground taps do not.
const STALLS = villageRoom.blocked.filter((r) => r.x > 0 && r.y > 0 && r.y < 100);
const stallCentre = (r: { x: number; y: number; width: number; height: number }) => ({
  x: r.x + r.width / 2,
  y: r.y + r.height / 2,
});

describe('VillageScene shop stalls', () => {
  it('has two shop cottages to tap', () => {
    expect(STALLS).toHaveLength(2);
  });

  it('opens the shop when the left cottage is tapped', async () => {
    const opened: unknown[] = [];
    const { scene, tap, settle } = await makeScene({ onStall: () => void opened.push(1) });
    scene.create();
    const c = stallCentre(STALLS[0]);
    tap(c.x, c.y);
    settle();
    expect(opened).toHaveLength(1);
  });

  it('opens the shop when the right cottage is tapped', async () => {
    const opened: unknown[] = [];
    const { scene, tap, settle } = await makeScene({ onStall: () => void opened.push(1) });
    scene.create();
    const c = stallCentre(STALLS[1]);
    tap(c.x, c.y);
    settle();
    expect(opened).toHaveLength(1);
  });

  it('does not open the shop for an ordinary tap on the village ground', async () => {
    const opened: unknown[] = [];
    const { scene, tap, settle } = await makeScene({ onStall: () => void opened.push(1) });
    scene.create();
    tap(160, 120);
    settle();
    expect(opened).toEqual([]);
  });

  it('does not open the shop for a tap on the winter gate', async () => {
    const opened: unknown[] = [];
    const { scene, tap, settle } = await makeScene({ onStall: () => void opened.push(1) });
    scene.create();
    tap(RETURN_POINT.x, RETURN_POINT.y);
    settle();
    expect(opened).toEqual([]);
  });

  it('does not throw when a stall is tapped and no hooks are registered', async () => {
    const { scene, tap, settle } = await makeScene({});
    scene.create();
    const c = stallCentre(STALLS[0]);
    tap(c.x, c.y);
    expect(() => settle()).not.toThrow();
  });
});

describe('VillageScene effects', () => {
  it('builds a looping animation for each effect sheet', async () => {
    const { scene, animConfigs } = await makeScene({});
    scene.create();
    for (const key of EFFECT_KEYS) {
      expect(animConfigs.map((c) => c.key), `${key} loop`).toContain(`${key}-loop`);
    }
  });

  it('plays every effect sprite when motion is allowed', async () => {
    const { scene, effects } = await makeScene({});
    scene.create();
    expect(effects()).toHaveLength(EFFECT_KEYS.length);
    for (const s of effects()) expect(s.played.length, `${s.key} plays`).toBeGreaterThan(0);
  });

  it('holds every effect sprite on one still frame under reduced motion and never plays it', async () => {
    setMotion(true);
    const { scene, effects } = await makeScene({});
    scene.create();
    expect(effects()).toHaveLength(EFFECT_KEYS.length);
    for (const s of effects()) {
      expect(s.played, `${s.key} does not play`).toEqual([]);
      expect(s.frameArg, `${s.key} holds frame 0`).toBe(0);
    }
  });

  it('keeps the boy on a still frame under reduced motion and he still reaches the gate', async () => {
    setMotion(true);
    const returns: unknown[] = [];
    const { scene, tap, boy, settle } = await makeScene({ onReturn: () => void returns.push(1) });
    scene.create();
    tap(RETURN_POINT.x, RETURN_POINT.y);
    settle();
    expect(boy().played).toEqual([]);
    expect(returns).toHaveLength(1);
    expect(Math.hypot(boy().x - RETURN_POINT.x, boy().y - RETURN_POINT.y)).toBeLessThan(10);
  });
});

describe('VillageScene shutdown', () => {
  it('removes its input listeners when the scene shuts down', async () => {
    const removed: string[] = [];
    const { scene } = await makeScene({});
    scene.input.off = (ev: string) => void removed.push(ev);
    const shutdown: (() => void)[] = [];
    scene.events.once = (_ev: string, fn: () => void) => void shutdown.push(fn);
    scene.create();
    for (const fn of shutdown) fn();
    expect(removed).toContain('pointerdown');
  });
});
