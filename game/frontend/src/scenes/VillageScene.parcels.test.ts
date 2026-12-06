import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PARCEL_SPOTS, type ParcelSpot } from '../room/parcelHitArea';
import { PARCEL_LIMIT } from '../room/snowJob';
import { CELL_SIZE } from '../room/walkController';

// Contract (parcels in the village):
//  - The scene loads the parcel art as the texture 'village-parcel' and draws one parcel per spot
//    still on the ground. A saved count of picked-up parcels comes in through the registry under
//    VILLAGE_PARCELS_KEY; with the limit reached no parcel is drawn.
//  - Tapping a parcel walks the boy to it. Once he stands there, the parcel is picked up: it is no
//    longer drawn and the `onParcel` hook fires once. The scene pays nothing itself.
//  - A tap on a parcel that is no longer drawn, or on a parcel once the limit is reached, does not
//    fire the hook: nothing more is paid.
//  - Taps on parcels never open the winter gate or a shop.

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

const PARCEL_KEY = 'village-parcel';

function makeStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
  };
}

/** A game object stand-in: setters return it, and what the scene removes or hides is recorded. */
function fakeObject(props: Record<string, unknown>) {
  const obj: any = { ...props, destroyed: false, visible: true, active: true, alpha: 1 };
  const self: any = new Proxy(obj, {
    get(t, prop: string) {
      if (prop in t) return t[prop];
      return () => self;
    },
    set(t, prop: string, value) {
      t[prop] = value;
      return true;
    },
  });
  obj.setVisible = (v: boolean) => {
    obj.visible = v;
    return self;
  };
  obj.setActive = (v: boolean) => {
    obj.active = v;
    return self;
  };
  obj.setAlpha = (v: number) => {
    obj.alpha = v;
    return self;
  };
  obj.destroy = () => {
    obj.destroyed = true;
  };
  obj.play = (k: string) => {
    obj.played = [...(obj.played ?? []), k];
    return self;
  };
  return self;
}

async function makeScene(opts: { hooks: Record<string, (...a: any[]) => void>; parcels?: number }) {
  vi.resetModules();
  const mod = await import('./VillageScene');
  const scene: any = new mod.VillageScene();
  const created = new Set<string>();
  const sprites: any[] = [];
  const loadedImages: { key: string; url: string }[] = [];
  const handlers: Record<string, (...a: any[]) => void> = {};
  const registry = new Map<string, unknown>([
    [mod.VILLAGE_HOOKS_KEY, opts.hooks],
    [mod.VILLAGE_PARCELS_KEY, opts.parcels ?? 0],
  ]);
  const make = (x: number, y: number, key: string, frame?: number) => {
    const s = fakeObject({ x, y, key, frameArg: frame });
    sprites.push(s);
    return s;
  };
  Object.assign(scene, {
    load: {
      image: (key: string, url: string) => void loadedImages.push({ key, url }),
      spritesheet: () => {},
    },
    add: {
      image: (x: number, y: number, key: string) => make(x, y, key),
      sprite: make,
    },
    anims: {
      create: (c: any) => void created.add(c.key),
      exists: (k: string) => created.has(k),
      generateFrameNumbers: (_k: string, r: any) => ({ range: r }),
    },
    cameras: { main: fakeObject({ getWorldPoint: (x: number, y: number) => ({ x, y }) }) },
    scale: {
      on: () => {},
      off: () => {},
      gameSize: { width: 640, height: 360 },
      updateBounds: () => {},
    },
    events: { on: () => {}, once: () => {}, off: () => {} },
    input: {
      on: (ev: string, fn: any) => {
        handlers[ev] = fn;
      },
      off: () => {},
      keyboard: { on: () => {}, off: () => {} },
    },
    game: {
      registry: {
        get: (k: string) => registry.get(k),
        set: (k: string, v: unknown) => void registry.set(k, v),
      },
      canvas: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 360 }) },
    },
  });

  const tap = (p: { x: number; y: number }) => handlers.pointerdown({ worldX: p.x, worldY: p.y });
  const boy = () => sprites.find((s) => /boy/.test(String(s.key)));
  /** Parcel sprites still drawn: not destroyed, hidden or inactive. */
  const drawnParcels = () =>
    sprites.filter((s) => s.key === PARCEL_KEY && !s.destroyed && s.visible && s.active && s.alpha > 0);
  /** Runs the scene's update loop until the boy stops walking. */
  const settle = (frames = 600) => {
    for (let i = 0; i < frames; i++) scene.update(0, 50);
  };
  return { scene, mod, tap, boy, loadedImages, drawnParcels, settle };
}

/** The parcel drawn nearest a spot, by its sprite position. */
const drawnAt = (sprites: { x: number; y: number }[], spot: ParcelSpot) =>
  sprites.some((s) => Math.hypot(s.x - spot.at.x, s.y - spot.at.y) < CELL_SIZE);

function setMotion(reduce: boolean) {
  const mql = { matches: reduce, addEventListener: () => {}, removeEventListener: () => {} };
  const matchMedia = vi.fn(() => mql);
  const storage = makeStorage();
  vi.stubGlobal('window', { matchMedia, localStorage: storage });
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('matchMedia', matchMedia);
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

describe('village parcels: drawing', () => {
  it('loads the parcel art as the village-parcel texture', async () => {
    const { scene, loadedImages } = await makeScene({ hooks: {} });
    scene.preload();
    const parcel = loadedImages.find((i) => i.key === PARCEL_KEY);
    expect(parcel, 'village-parcel loaded').toBeDefined();
    expect(parcel!.url).toMatch(/village-parcel\.png$/);
  });

  it('draws every parcel on a fresh game', async () => {
    const { scene, drawnParcels } = await makeScene({ hooks: {}, parcels: 0 });
    scene.create();
    expect(drawnParcels()).toHaveLength(PARCEL_LIMIT);
    for (const spot of PARCEL_SPOTS) {
      expect(drawnAt(drawnParcels(), spot), `parcel ${spot.index}`).toBe(true);
    }
  });

  it('draws only the parcels not yet picked up for a saved count of 2', async () => {
    const { scene, drawnParcels } = await makeScene({ hooks: {}, parcels: 2 });
    scene.create();
    expect(drawnParcels()).toHaveLength(PARCEL_LIMIT - 2);
    expect(drawnAt(drawnParcels(), PARCEL_SPOTS[2])).toBe(true);
  });

  it('draws no parcels when the snow job limit is already reached', async () => {
    const { scene, drawnParcels } = await makeScene({ hooks: {}, parcels: PARCEL_LIMIT });
    scene.create();
    expect(drawnParcels()).toEqual([]);
  });
});

describe('village parcels: tapping', () => {
  it('walks the boy to a parcel he is tapped toward', async () => {
    const { scene, tap, boy, settle } = await makeScene({ hooks: { onParcel: () => {} } });
    scene.create();
    const spot = PARCEL_SPOTS[0];
    tap(spot.at);
    settle();
    expect(Math.hypot(boy().x - spot.at.x, boy().y - spot.at.y)).toBeLessThan(2 * CELL_SIZE);
  });

  it('picks the parcel up once the boy stands there, firing onParcel exactly once', async () => {
    const picks: unknown[] = [];
    const { scene, tap, boy, settle } = await makeScene({
      hooks: { onParcel: () => void picks.push(1) },
      parcels: 0,
    });
    scene.create();
    const spot = PARCEL_SPOTS[0];
    tap(spot.at);
    scene.update(0, 50);
    expect(picks).toHaveLength(0);
    settle();
    expect(picks).toHaveLength(1);
    expect(Math.hypot(boy().x - spot.at.x, boy().y - spot.at.y)).toBeLessThan(2 * CELL_SIZE);
  });

  it('has the boy at the parcel when onParcel fires, not before', async () => {
    let at: { x: number; y: number } | null = null;
    const { scene, tap, boy, settle } = await makeScene({
      hooks: {
        onParcel: () => {
          at = { x: boy().x, y: boy().y };
        },
      },
    });
    scene.create();
    const spot = PARCEL_SPOTS[1];
    tap(spot.at);
    settle();
    expect(at).not.toBeNull();
    expect(Math.hypot(at!.x - spot.at.x, at!.y - spot.at.y)).toBeLessThan(2 * CELL_SIZE);
  });

  it('no longer draws the parcel once it is picked up, and leaves the others drawn', async () => {
    const { scene, tap, drawnParcels, settle } = await makeScene({ hooks: { onParcel: () => {} }, parcels: 0 });
    scene.create();
    tap(PARCEL_SPOTS[0].at);
    settle();
    expect(drawnParcels()).toHaveLength(PARCEL_LIMIT - 1);
    expect(drawnAt(drawnParcels(), PARCEL_SPOTS[0])).toBe(false);
    expect(drawnAt(drawnParcels(), PARCEL_SPOTS[1])).toBe(true);
  });

  it('picking up all three fires onParcel three times and then draws no parcels', async () => {
    const picks: unknown[] = [];
    const { scene, tap, drawnParcels, settle } = await makeScene({
      hooks: { onParcel: () => void picks.push(1) },
      parcels: 0,
    });
    scene.create();
    for (const spot of PARCEL_SPOTS) {
      tap(spot.at);
      settle();
    }
    expect(picks).toHaveLength(PARCEL_LIMIT);
    expect(drawnParcels()).toEqual([]);
  });

  it('a tap on a parcel once the limit is reached does not fire onParcel', async () => {
    const picks: unknown[] = [];
    const { scene, tap, settle } = await makeScene({
      hooks: { onParcel: () => void picks.push(1) },
      parcels: PARCEL_LIMIT,
    });
    scene.create();
    for (const spot of PARCEL_SPOTS) {
      tap(spot.at);
      settle();
    }
    expect(picks).toEqual([]);
  });

  it('a tap on a parcel that is no longer drawn does not fire onParcel again', async () => {
    const picks: unknown[] = [];
    const { scene, tap, settle } = await makeScene({
      hooks: { onParcel: () => void picks.push(1) },
      parcels: 0,
    });
    scene.create();
    tap(PARCEL_SPOTS[0].at);
    settle();
    tap(PARCEL_SPOTS[0].at);
    settle();
    expect(picks).toHaveLength(1);
  });

  it('a saved count of 2 draws one parcel, and tapping it picks it up', async () => {
    const picks: unknown[] = [];
    const { scene, tap, drawnParcels, settle } = await makeScene({
      hooks: { onParcel: () => void picks.push(1) },
      parcels: 2,
    });
    scene.create();
    expect(drawnParcels()).toHaveLength(1);
    tap(PARCEL_SPOTS[2].at);
    settle();
    expect(picks).toHaveLength(1);
    expect(drawnParcels()).toEqual([]);
  });

  it('does not open the winter gate or a shop on a parcel tap', async () => {
    const returns: unknown[] = [];
    const opened: unknown[] = [];
    const { scene, tap, settle } = await makeScene({
      hooks: { onParcel: () => {}, onReturn: () => void returns.push(1), onStall: () => void opened.push(1) },
    });
    scene.create();
    tap(PARCEL_SPOTS[0].at);
    settle();
    expect(returns).toEqual([]);
    expect(opened).toEqual([]);
  });

  it('does not throw when a parcel is picked up and no hooks are registered', async () => {
    const { scene, tap, settle } = await makeScene({ hooks: {} });
    scene.create();
    tap(PARCEL_SPOTS[0].at);
    expect(() => settle()).not.toThrow();
  });
});
