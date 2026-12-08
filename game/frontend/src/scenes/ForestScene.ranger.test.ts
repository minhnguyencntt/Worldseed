import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forestRoom } from '../room/rooms/forestRoom';
import { createStateStore, type StateStore } from '../room/gameState';
import { GARDEN_NEIGHBOUR_KEY, NEIGHBOUR_STILL_FRAME } from './gardenAnimations';
import type { ForestHooks } from './ForestScene';

// The ranger is a tappable character of the Green Forest. Its art is the garden neighbour's sprite sheet
// (GARDEN_NEIGHBOUR_KEY) with a forest-green tint, as temporary art. A tap on the ranger walks the boy beside
// him and fires the onRanger hook once, when the boy arrives. The seed bag, the lantern and the trail keep
// their own hooks.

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

function makeStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
  };
}

/** A display object that accepts any Phaser call; the methods the scene reads or sets are real. */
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

const BOY_KEY_PART = 'boy';
const BAG_KEY_PART = 'seed-bag';

const at = (id: string) => {
  const o = forestRoom.objects.find((obj) => obj.id === id);
  if (!o) throw new Error(`forest room has no ${id} object`);
  return o.position;
};

const bagCount = (store: StateStore) => store.state.inventory.filter((i) => i.id === 'seed-bag').length;

function setMotion(reduce: boolean) {
  const mql = { matches: reduce, addEventListener: () => {}, removeEventListener: () => {} };
  const matchMedia = vi.fn(() => mql);
  const storage = makeStorage();
  vi.stubGlobal('window', { matchMedia, localStorage: storage });
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('matchMedia', matchMedia);
}

/** True when a point lies strictly inside one of the forest room's blocked areas. */
function insideBlocked(p: { x: number; y: number }) {
  return forestRoom.blocked.some(
    (r) => p.x > r.x && p.x < r.x + r.width && p.y > r.y && p.y < r.y + r.height,
  );
}

/**
 * Builds the forest scene against a fake Phaser. `store` is the shared game state the scene reads from the
 * registry; the hooks are what main.ts wires to the store and the screens.
 */
async function makeScene(hooks: ForestHooks = {}, store: StateStore = createStateStore(makeStorage())) {
  vi.resetModules();
  const mod = await import('./ForestScene');
  const scene: any = new mod.ForestScene();
  const created = new Set<string>();
  const display: any[] = [];
  const loaded: { key: string; config: any }[] = [];
  const sprites = () => display.filter((d) => d.isSprite);
  const inputOn: [string, (...a: any[]) => void][] = [];
  const inputOff: [string, (...a: any[]) => void][] = [];
  const scaleOff: [string, unknown][] = [];
  const tweenAdds: unknown[] = [];
  const graphics = { count: 0 };
  const texts = { count: 0 };
  const handlers: Record<string, (...a: any[]) => void> = {};
  let shutdown: (() => void) | undefined;
  const registry = new Map<string, unknown>([
    [mod.FOREST_HOOKS_KEY, hooks],
    [mod.FOREST_STATE_KEY, store.state],
  ]);
  const track = <T>(o: T): T => {
    display.push(o);
    return o;
  };
  const sprite = (x: number, y: number, key: string, frame?: number) => {
    const s: any = track(
      chain({
        x,
        y,
        key,
        frameShown: frame,
        isSprite: true,
        visible: true,
        destroyed: false,
        played: [] as string[],
        play: (k: string) => {
          if (!created.has(k)) throw new Error(`Missing animation: ${k}`);
          s.played.push(k);
        },
        setFrame: (f: number) => {
          s.frameShown = f;
          return s;
        },
        setTexture: (_k: string, f?: number) => {
          s.frameShown = f;
          return s;
        },
        setTint: (c: number) => {
          s.tint = c;
          return s;
        },
        setVisible: (v: boolean) => {
          s.visible = v;
          return s;
        },
        destroy: () => {
          s.destroyed = true;
        },
      }),
    );
    return s;
  };
  const image = (x: number, y: number, key: string) => {
    const i: any = track(
      chain({
        x,
        y,
        key,
        isSprite: false,
        visible: true,
        destroyed: false,
        setVisible: (v: boolean) => {
          i.visible = v;
          return i;
        },
        destroy: () => {
          i.destroyed = true;
        },
      }),
    );
    return i;
  };
  Object.assign(scene, {
    load: {
      image: () => {},
      spritesheet: (key: string, _url: string, config: any) => void loaded.push({ key, config }),
    },
    add: {
      image,
      sprite,
      graphics: () => {
        graphics.count++;
        return chain();
      },
      text: () => {
        texts.count++;
        return chain();
      },
    },
    anims: {
      create: (c: any) => {
        created.add(c.key);
      },
      exists: (k: string) => created.has(k),
      generateFrameNumbers: (_k: string, r: any) => ({ range: r }),
    },
    tweens: {
      add: (cfg: unknown) => {
        tweenAdds.push(cfg);
        return chain();
      },
    },
    cameras: { main: chain({ getWorldPoint: (x: number, y: number) => ({ x, y }) }) },
    scale: {
      on: () => {},
      off: (ev: string, fn: unknown) => void scaleOff.push([ev, fn]),
      gameSize: { width: 640, height: 360 },
      updateBounds: () => {},
    },
    events: {
      on: () => {},
      once: (ev: string, fn: () => void) => {
        if (ev === 'shutdown') shutdown = fn;
      },
      off: () => {},
    },
    input: {
      on: (ev: string, fn: any) => {
        handlers[ev] = fn;
        inputOn.push([ev, fn]);
      },
      off: (ev: string, fn: any) => void inputOff.push([ev, fn]),
      keyboard: {
        on: (ev: string, fn: any) => void inputOn.push([`keyboard:${ev}`, fn]),
        off: (ev: string, fn: any) => void inputOff.push([`keyboard:${ev}`, fn]),
      },
    },
    game: {
      registry: { get: (k: string) => registry.get(k), set: (k: string, v: unknown) => void registry.set(k, v) },
      canvas: {
        getBoundingClientRect: () => ({ left: 0, top: 0, width: forestRoom.width, height: forestRoom.height }),
        parentElement: {},
      },
    },
  });
  const tap = (x: number, y: number) => handlers.pointerdown({ worldX: x, worldY: y });
  const tapAt = (id: string) => tap(at(id).x, at(id).y);
  const boy = () => sprites().find((s) => String(s.key).includes(BOY_KEY_PART));
  const ranger = () => sprites().find((s) => s.key === GARDEN_NEIGHBOUR_KEY);
  const bagSprite = () => display.find((d) => String(d.key).includes(BAG_KEY_PART));
  /** The bag is shown when it is on the screen and not hidden or destroyed. */
  const bagShown = () => {
    const b = bagSprite();
    return !!b && b.visible !== false && !b.destroyed;
  };
  /** Runs the scene's update loop until the boy stops walking, recording where he stands each frame. */
  const settle = (frames = 600) => {
    const path: { x: number; y: number }[] = [];
    for (let i = 0; i < frames; i++) {
      scene.update(0, 50);
      const b = boy();
      if (b) path.push({ x: b.x, y: b.y });
    }
    return path;
  };
  return {
    scene,
    mod,
    store,
    tap,
    tapAt,
    boy,
    ranger,
    bagShown,
    display,
    loaded,
    settle,
    inputOn,
    inputOff,
    scaleOff,
    tweenAdds,
    graphics,
    texts,
    shutdown: () => shutdown?.(),
  };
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

/** A started store on the forest screen, the boy standing at the room's spawn. */
function forestStore(storage = makeStorage()): StateStore {
  const store = createStateStore(storage);
  store.update((s) => {
    s.started = true;
    s.screen = 'forest';
    s.position = { ...(forestRoom.spawn ?? { x: 160, y: 120 }) };
    s.facing = 'down';
  });
  return store;
}

/** The ranger's drawn feet: the bottom-centre of his sprite frame. */
function rangerFeet(ranger: { x: number; y: number }) {
  return { x: ranger.x, y: ranger.y };
}

describe('ForestScene ranger art', () => {
  it('draws a ranger on the forest screen for a boy who has not handed anything over', async () => {
    const { scene, ranger } = await makeScene({}, forestStore());
    scene.create();
    expect(ranger()).toBeDefined();
    expect(ranger().destroyed).not.toBe(true);
    expect(ranger().visible).not.toBe(false);
  });

  it('loads the garden neighbour sprite sheet at its 32x48 frame size for the ranger', async () => {
    const { scene, loaded } = await makeScene({}, forestStore());
    scene.create();
    const sheet = loaded.find((l) => l.key === GARDEN_NEIGHBOUR_KEY);
    expect(sheet, 'the neighbour sheet is loaded on the forest screen').toBeDefined();
    expect(sheet!.config).toEqual({ frameWidth: 32, frameHeight: 48 });
  });

  it('tints the ranger forest green: the green channel is the strongest', async () => {
    const { scene, ranger } = await makeScene({}, forestStore());
    scene.create();
    const tint = ranger().tint;
    expect(typeof tint).toBe('number');
    const r = (tint >> 16) & 0xff;
    const g = (tint >> 8) & 0xff;
    const b = tint & 0xff;
    expect(g).toBeGreaterThan(r);
    expect(g).toBeGreaterThan(b);
  });

  it('animates the ranger with the neighbour idle loop while motion is allowed', async () => {
    const { scene, ranger, settle } = await makeScene({}, forestStore());
    scene.create();
    settle(20);
    expect(ranger().played.some((k: string) => k.includes(GARDEN_NEIGHBOUR_KEY))).toBe(true);
  });

  it('holds the still frame of the neighbour sheet and plays nothing under reduced motion', async () => {
    setMotion(true);
    const { scene, ranger, settle } = await makeScene({}, forestStore());
    scene.create();
    settle(20);
    expect(ranger().played).toEqual([]);
    expect(ranger().frameShown).toBe(NEIGHBOUR_STILL_FRAME);
  });

  it('shows no hint, highlight or label on the ranger: no graphics, no text, no tween', async () => {
    const { scene, tapAt, settle, graphics, texts, tweenAdds } = await makeScene({ onRanger: () => {} }, forestStore());
    scene.create();
    settle(20);
    expect(graphics.count).toBe(0);
    expect(texts.count).toBe(0);
    expect(tweenAdds).toEqual([]);
    tapAt('seed-bag');
    settle();
    expect(graphics.count).toBe(0);
    expect(texts.count).toBe(0);
    expect(tweenAdds).toEqual([]);
  });
});

describe('ForestScene ranger tap', () => {
  it('walks the boy beside the ranger and fires onRanger once when he arrives', async () => {
    const calls: number[] = [];
    const { scene, ranger, tap, settle, boy } = await makeScene({ onRanger: () => void calls.push(1) }, forestStore());
    scene.create();
    const feet = rangerFeet(ranger());
    tap(feet.x, feet.y - 24);
    settle();
    expect(calls).toHaveLength(1);
    // beside him: the boy stands within arm's reach of his feet, and not on the ranger's drawn frame
    const b = boy();
    expect(Math.hypot(b.x - feet.x, b.y - feet.y)).toBeLessThanOrEqual(32);
    const onHim = Math.abs(b.x - feet.x) < 16 && b.y > feet.y - 48 && b.y <= feet.y;
    expect(onHim, 'the boy does not stand on the ranger').toBe(false);
  });

  it('does not fire onRanger while the boy is still walking to him', async () => {
    const calls: number[] = [];
    const { scene, ranger, tap } = await makeScene({ onRanger: () => void calls.push(1) }, forestStore());
    scene.create();
    const feet = rangerFeet(ranger());
    tap(feet.x, feet.y - 24);
    for (let i = 0; i < 3; i++) scene.update(0, 50);
    expect(calls).toEqual([]);
  });

  it('fires onRanger once for one tap, not again as the scene keeps updating', async () => {
    const calls: number[] = [];
    const { scene, ranger, tap, settle } = await makeScene({ onRanger: () => void calls.push(1) }, forestStore());
    scene.create();
    const feet = rangerFeet(ranger());
    tap(feet.x, feet.y - 24);
    settle();
    settle(200);
    expect(calls).toHaveLength(1);
  });

  it('a tap anywhere on the ranger at least 44 px across fires onRanger (the four corners and the centre of a 44x44 square)', async () => {
    const calls: number[] = [];
    const { scene, ranger, tap, settle } = await makeScene({ onRanger: () => void calls.push(1) }, forestStore());
    scene.create();
    const feet = rangerFeet(ranger());
    const cx = feet.x;
    const cy = feet.y - 24;
    const points = [
      { x: cx, y: cy },
      { x: cx - 22, y: cy - 22 },
      { x: cx + 22, y: cy - 22 },
      { x: cx - 22, y: cy + 22 },
      { x: cx + 22, y: cy + 22 },
    ];
    for (const p of points) {
      const before = calls.length;
      tap(p.x, p.y);
      settle();
      expect(calls.length - before, `a tap at (${p.x}, ${p.y}) reaches the ranger`).toBe(1);
    }
  });

  it('the ranger tap square is clear of the seed bag, the lantern and the trail', async () => {
    const { scene, ranger } = await makeScene({}, forestStore());
    scene.create();
    const feet = rangerFeet(ranger());
    const left = feet.x - 22;
    const right = feet.x + 22;
    const top = feet.y - 46;
    const bottom = feet.y - 2;
    for (const id of ['seed-bag', 'fallen-lantern', 'trail']) {
      const p = at(id);
      const inside = p.x >= left && p.x <= right && p.y >= top && p.y <= bottom;
      expect(inside, `${id} lies outside the ranger's tap square`).toBe(false);
    }
  });

  it('the ranger tap square stands on open ground: no part of it lies inside a blocked area of the forest', async () => {
    const { scene, ranger } = await makeScene({}, forestStore());
    scene.create();
    const feet = rangerFeet(ranger());
    const corners = [
      { x: feet.x - 22, y: feet.y - 46 },
      { x: feet.x + 22, y: feet.y - 46 },
      { x: feet.x - 22, y: feet.y - 2 },
      { x: feet.x + 22, y: feet.y - 2 },
    ];
    // the ranger stands on the grass: his feet are not inside a tree or rock
    expect(insideBlocked(feet)).toBe(false);
    expect(corners.some((c) => insideBlocked(c))).toBe(false);
  });

  it('a tap on the ranger then a tap elsewhere mid-walk cancels the ranger visit', async () => {
    const calls: number[] = [];
    const { scene, ranger, tap, settle } = await makeScene({ onRanger: () => void calls.push(1) }, forestStore());
    scene.create();
    const feet = rangerFeet(ranger());
    tap(feet.x, feet.y - 24);
    for (let i = 0; i < 3; i++) scene.update(0, 50);
    tap(160, 100);
    settle();
    expect(calls).toEqual([]);
  });
});

describe('ForestScene taps keep their own hooks beside the ranger', () => {
  it('a tap on the seed bag still takes the bag and does not fire onRanger', async () => {
    const calls: string[] = [];
    const store = forestStore();
    const { scene, tapAt, settle } = await makeScene(
      {
        onRanger: () => void calls.push('ranger'),
        onTakeSeedBag: () => void calls.push('bag'),
      },
      store,
    );
    scene.create();
    tapAt('seed-bag');
    settle();
    expect(calls).toEqual(['bag']);
    expect(bagCount(store)).toBe(0);
  });

  it('a tap on the fallen lantern still shows its line and does not fire onRanger', async () => {
    const calls: string[] = [];
    const { scene, tapAt, settle } = await makeScene({
      onRanger: () => void calls.push('ranger'),
      onInspect: (l: string) => void calls.push(`inspect:${l}`),
    });
    scene.create();
    tapAt('fallen-lantern');
    settle();
    expect(calls).toHaveLength(1);
    expect(calls[0].startsWith('inspect:')).toBe(true);
  });

  it('a tap on the trail still goes home and does not fire onRanger', async () => {
    const calls: string[] = [];
    const { scene, tapAt, settle } = await makeScene({
      onRanger: () => void calls.push('ranger'),
      onTrailTap: () => void calls.push('trail'),
    });
    scene.create();
    tapAt('trail');
    settle();
    expect(calls).toEqual(['trail']);
  });

  it('taps on the seed bag, the lantern and the trail never fire onRanger, however many', async () => {
    const calls: string[] = [];
    const store = forestStore();
    const { scene, tapAt, settle } = await makeScene(
      {
        onRanger: () => void calls.push('ranger'),
        onTakeSeedBag: () => void calls.push('bag'),
        onInspect: () => void calls.push('lantern'),
        onTrailTap: () => void calls.push('trail'),
      },
      store,
    );
    scene.create();
    for (let i = 0; i < 3; i++) {
      tapAt('seed-bag');
      settle();
      tapAt('fallen-lantern');
      settle();
      tapAt('trail');
      settle();
    }
    expect(calls).not.toContain('ranger');
  });

  it('a tap on the ranger takes nothing from the backpack and leaves the bag where it was', async () => {
    const store = forestStore();
    const { scene, ranger, tap, settle, bagShown } = await makeScene({ onRanger: () => {} }, store);
    scene.create();
    const feet = rangerFeet(ranger());
    tap(feet.x, feet.y - 24);
    settle();
    expect(bagCount(store)).toBe(0);
    expect(bagShown()).toBe(true);
  });
});

describe('ForestScene ranger leaving', () => {
  it('a tap on the ranger after leaving the forest fires no hook', async () => {
    const calls: number[] = [];
    const { scene, ranger, tap, settle, shutdown, boy } = await makeScene({ onRanger: () => void calls.push(1) }, forestStore());
    scene.create();
    const feet = rangerFeet(ranger());
    const start = { x: boy().x, y: boy().y };
    shutdown();
    tap(feet.x, feet.y - 24);
    settle();
    expect(calls).toEqual([]);
    expect({ x: boy().x, y: boy().y }).toEqual(start);
  });

  it('turns off every input listener the forest turned on, as before the ranger', async () => {
    const { scene, inputOn, inputOff, scaleOff, shutdown } = await makeScene({}, forestStore());
    scene.create();
    expect(inputOn.length).toBeGreaterThan(0);
    shutdown();
    for (const [ev, fn] of inputOn) {
      expect(inputOff.some(([e, f]) => e === ev && f === fn), `${ev} listener is removed`).toBe(true);
    }
    expect(scaleOff.some(([ev]) => ev === 'resize')).toBe(true);
  });
});

describe('ForestScene ranger under reduced motion', () => {
  it('the boy still reaches the ranger and onRanger fires once', async () => {
    setMotion(true);
    const calls: number[] = [];
    const { scene, ranger, tap, settle, boy } = await makeScene({ onRanger: () => void calls.push(1) }, forestStore());
    scene.create();
    const feet = rangerFeet(ranger());
    tap(feet.x, feet.y - 24);
    settle();
    expect(calls).toHaveLength(1);
    expect(Math.hypot(boy().x - feet.x, boy().y - feet.y)).toBeLessThanOrEqual(32);
  });
});
