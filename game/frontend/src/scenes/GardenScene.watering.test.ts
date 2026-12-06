import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadState, createStateStore, STORAGE_KEY, type StateStore, type GameState } from '../room/gameState';
import { createItem, SOIL_PATCH_PLACE, useItem } from '../room/items';
import { water, WATERING_FIRST_LINE, WATERING_REPEAT_LINE } from '../room/interactions';
import { gardenRoom } from '../room/rooms/gardenRoom';
import { SOIL_PATCH_AREA, getGardenZoom } from './GardenScene';

// Contract (watering the garden sprout, what these tests rely on):
//  - GardenHooks gains onWater(): string. It applies the watering rule (water() from room/interactions)
//    to the shared state, saves it, and returns the boy's line: WATERING_FIRST_LINE the first time,
//    WATERING_REPEAT_LINE after that.
//  - The scene says the returned line through onSay, once per accepted tap.
//  - A tap on the planted, unwatered sprout (the soil patch area) walks the boy to the patch. Taps while
//    he walks or while the watering plays are ignored. On arrival he waters it: a played animation whose key
//    contains 'water' plays once, and onWater is called once.
//  - Once watered, the sprout (key contains 'sprout') is replaced by the grown plant (key contains 'grown').
//    A watered save shows the grown plant when the garden is entered or reloaded.
//  - A tap on the grown plant reports WATERING_REPEAT_LINE and plays neither a watering animation nor a
//    growing animation (a key containing 'grow' not followed by 'n').
//  - Reduced motion: no watering animation plays, a still frame stands in, and the same state changes happen.
//  - Tapping with the seed on an empty, unplanted patch still plants as before (no watering).
//  - The plant's touch target is at least 44 CSS px square at the smallest real garden zoom.
//  - Note: a tap on a planted patch now waters it, so the planted-patch cases in GardenScene.soilPatch.test.ts
//    (which expect no journal change on such a tap) describe the behaviour before this ticket.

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

const STEP_MS = 50;
const WALK_TICKS = 600;

type Hooks = Record<string, (...args: any[]) => unknown>;
type Timer = { at: number; run: () => void; cancelled: boolean; remove(): void; stop(): void };
type Handler = { ev: string; fn: (...args: any[]) => void; once: boolean };

function makeStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
  };
}

function setMotion(reduce: boolean) {
  const mql = { matches: reduce, addEventListener: () => {}, removeEventListener: () => {} };
  const matchMedia = vi.fn(() => mql);
  const storage = makeStorage();
  vi.stubGlobal('window', { matchMedia, localStorage: storage });
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('matchMedia', matchMedia);
}

/** Phaser-free clock: delayed calls, tweens and animation completions fire as the test steps time. */
class Clock {
  now = 0;
  private timers: Timer[] = [];
  readonly anims = new Map<string, { frames: number; fps: number; repeat: number }>();

  schedule(delay: number, run: () => void): Timer {
    const t: Timer = {
      at: this.now + delay,
      run,
      cancelled: false,
      remove: () => {
        t.cancelled = true;
      },
      stop: () => {
        t.cancelled = true;
      },
    };
    this.timers.push(t);
    return t;
  }

  /** Timers that have not been cancelled and not yet fired. */
  live(): number {
    return this.timers.filter((t) => !t.cancelled).length;
  }

  step(): void {
    this.now += STEP_MS;
    const due = this.timers.filter((t) => !t.cancelled && t.at <= this.now);
    this.timers = this.timers.filter((t) => !t.cancelled && t.at > this.now);
    for (const t of due) if (!t.cancelled) t.run();
  }
}

class FakeSprite {
  played: string[] = [];
  visible = true;
  alpha = 1;
  frame: number;
  readonly anims = { stop: () => this.stop() };
  private handlers: Handler[] = [];
  private completion?: Timer;

  constructor(
    private readonly clock: Clock,
    public x: number,
    public y: number,
    public key: string,
    frame: number,
  ) {
    this.frame = frame;
  }

  setOrigin() {
    return this;
  }
  setDepth() {
    return this;
  }
  setScale() {
    return this;
  }
  setTexture(key: string, frame?: number) {
    this.key = key;
    this.frame = frame ?? 0;
    return this;
  }
  setFrame(frame: number) {
    this.frame = frame;
    return this;
  }
  setVisible(visible: boolean) {
    this.visible = visible;
    return this;
  }
  setAlpha(alpha: number) {
    this.alpha = alpha;
    return this;
  }
  play(key: string) {
    const a = this.clock.anims.get(key);
    if (!a) throw new Error(`Missing animation: ${key}`);
    this.played.push(key);
    this.completion?.stop();
    this.completion = undefined;
    if (a.repeat < 0) return this;
    this.completion = this.clock.schedule((a.frames / a.fps) * 1000, () => this.emit('animationcomplete', key));
    return this;
  }
  stop() {
    this.completion?.stop();
    this.completion = undefined;
    return this;
  }
  on(ev: string, fn: (...args: any[]) => void) {
    this.handlers.push({ ev, fn, once: false });
    return this;
  }
  once(ev: string, fn: (...args: any[]) => void) {
    this.handlers.push({ ev, fn, once: true });
    return this;
  }
  off(ev: string, fn: (...args: any[]) => void) {
    this.handlers = this.handlers.filter((h) => !(h.ev === ev && h.fn === fn));
    return this;
  }
  emit(ev: string, ...args: unknown[]) {
    for (const h of [...this.handlers]) {
      if (h.ev !== ev) continue;
      if (h.once) this.handlers = this.handlers.filter((x) => x !== h);
      h.fn(...args);
    }
  }
  destroy() {
    this.stop();
    this.handlers = [];
  }
}

function chain(): any {
  const target: any = {};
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

async function mountGarden(store: StateStore, hooks: Hooks, reduce = false) {
  setMotion(reduce);
  vi.resetModules();
  const mod = await import('./GardenScene');
  const scene: any = new mod.GardenScene();
  const clock = new Clock();
  const sprites: FakeSprite[] = [];
  const shutdownFns: (() => void)[] = [];
  const handlers: Record<string, (p: { worldX: number; worldY: number }) => void> = {};
  const registry = new Map<string, unknown>([
    [mod.GARDEN_HOOKS_KEY, hooks],
    [mod.GARDEN_STATE_KEY, store.state],
  ]);
  Object.assign(scene, {
    load: {
      image: () => {},
      spritesheet: () => {},
    },
    add: {
      image: () => chain(),
      sprite: (x: number, y: number, key: string, frame?: number) => {
        const s = new FakeSprite(clock, x, y, key, frame ?? 0);
        sprites.push(s);
        return s;
      },
    },
    time: { delayedCall: (ms: number, cb: () => void) => clock.schedule(ms, cb) },
    tweens: {
      add: (cfg: any) => clock.schedule((cfg.delay ?? 0) + (cfg.duration ?? 0), () => cfg.onComplete?.()),
      killTweensOf: () => {},
    },
    anims: {
      create: (c: any) =>
        clock.anims.set(c.key, {
          frames: c.frames.end - c.frames.start + 1,
          fps: c.frameRate,
          repeat: c.repeat ?? 0,
        }),
      exists: (k: string) => clock.anims.has(k),
      generateFrameNumbers: (_k: string, r: { start?: number; end?: number }) => ({
        start: r.start ?? 0,
        end: r.end ?? 3,
      }),
    },
    cameras: { main: chain() },
    scale: {
      on: () => {},
      off: () => {},
      gameSize: { width: 640, height: 360 },
      updateBounds: () => {},
    },
    events: {
      on: () => {},
      once: (_ev: string, fn: () => void) => void shutdownFns.push(fn),
      off: () => {},
    },
    input: {
      on: (ev: string, fn: (p: { worldX: number; worldY: number }) => void) => {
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
  scene.preload();
  scene.create();

  const run = (ticks = WALK_TICKS) => {
    for (let i = 0; i < ticks; i++) {
      clock.step();
      scene.update(clock.now, STEP_MS);
    }
  };
  /** Runs until the condition holds (or the limit), so a test waits on the real state, not a fixed time. */
  const runUntil = (cond: () => boolean, limit = 600) => {
    for (let i = 0; i < limit && !cond(); i++) run(1);
  };
  return {
    scene,
    clock,
    sprites,
    run,
    runUntil,
    shutdown: () => {
      for (const fn of shutdownFns) fn();
    },
    tapAt: (x: number, y: number) => handlers.pointerdown!({ worldX: x, worldY: y }),
    boy: () => sprites.find((s) => s.key.startsWith('boy'))!,
  };
}

type Mount = Awaited<ReturnType<typeof mountGarden>>;

const patchObject = () => {
  const o = gardenRoom.objects.find((x) => x.id === 'soil-patch');
  if (!o) throw new Error('gardenRoom has no soil-patch object');
  return o;
};
const patchPoint = () => ({ ...patchObject().position });

const dist = (m: Mount, p: { x: number; y: number }) => Math.hypot(m.boy().x - p.x, m.boy().y - p.y);
const seedCount = (s: GameState) => s.inventory.filter((i) => i.id === 'seed').length;
const allPlayed = (m: Mount) => m.sprites.flatMap((s) => s.played);
const waterPlays = (m: Mount) => allPlayed(m).filter((k) => /water/i.test(k)).length;
const growPlays = (m: Mount) => allPlayed(m).filter((k) => /grow(?!n)/i.test(k)).length;
const sproutShown = (m: Mount) => m.sprites.some((s) => /sprout/i.test(s.key) && s.visible && s.alpha > 0);
const grownShown = (m: Mount) => m.sprites.some((s) => /grown/i.test(s.key) && s.visible && s.alpha > 0);

/** A store holding a fresh game, with the seed, the patch and the watering changed as asked. */
function storeWith(
  options: { seed?: boolean; planted?: boolean; watered?: boolean; storage?: ReturnType<typeof makeStorage> } = {},
): StateStore {
  const store = createStateStore(options.storage ?? makeStorage());
  store.update((s) => {
    if (options.seed === false) s.inventory = [];
    else s.inventory.push(createItem('seed'));
    if (options.planted) s.patch = 'planted';
    if (options.watered) s.watered = true;
  });
  return store;
}

/** The garden's hooks: the boy's lines, the watering rule backed by the real store, and the planting action. */
function hooksFor(store: StateStore, options: { water?: boolean; plant?: boolean } = {}) {
  const says: string[] = [];
  const waters: number[] = [];
  const hooks: Hooks = {
    onSay: (line: string) => void says.push(line),
    onGateTap: () => {},
  };
  if (options.plant !== false) {
    hooks.onPlant = () => {
      let used = false;
      store.update((s) => {
        used = useItem(s, 'seed', SOIL_PATCH_PLACE).used;
      });
      return used;
    };
  }
  if (options.water !== false) {
    hooks.onWater = () => {
      let text = '';
      store.update((s) => {
        text = water(s).text;
      });
      waters.push(1);
      return text;
    };
  }
  return { hooks, says, waters };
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

describe('watering the sprout: one tap walks him there, waters it and shows the grown plant', () => {
  it('a tap walks the boy to the sprout and does not water it on the way', async () => {
    const store = storeWith({ planted: true, seed: false });
    const { hooks, waters } = hooksFor(store);
    const m = await mountGarden(store, hooks);
    const p = patchPoint();
    const before = dist(m, p);
    m.tapAt(p.x, p.y);
    m.run(3);
    expect(dist(m, p)).toBeLessThan(before);
    expect(store.state.watered).toBe(false);
    expect(waters).toHaveLength(0);
    expect(waterPlays(m)).toBe(0);
  });

  it('on arrival the watering animation plays once and the boy stands still while it plays', async () => {
    const store = storeWith({ planted: true, seed: false });
    const { hooks } = hooksFor(store);
    const m = await mountGarden(store, hooks);
    const p = patchPoint();
    m.tapAt(p.x, p.y);
    m.runUntil(() => waterPlays(m) > 0);
    expect(waterPlays(m)).toBe(1);
    expect(dist(m, p)).toBeLessThanOrEqual(40);
    const at = { x: m.boy().x, y: m.boy().y };
    m.run(60);
    expect(m.boy().x).toBe(at.x);
    expect(m.boy().y).toBe(at.y);
    expect(waterPlays(m)).toBe(1);
  });

  it('the state is saved as watered, and the saved game agrees with the live one', async () => {
    const storage = makeStorage();
    const store = storeWith({ planted: true, seed: false, storage });
    const { hooks } = hooksFor(store);
    const m = await mountGarden(store, hooks);
    m.tapAt(patchPoint().x, patchPoint().y);
    m.run();
    expect(store.state.watered).toBe(true);
    expect(store.state.patch).toBe('planted');
    const saved = loadState(storage);
    expect(saved.watered).toBe(true);
    expect(saved.patch).toBe('planted');
  });

  it('the grown plant replaces the sprout', async () => {
    const store = storeWith({ planted: true, seed: false });
    const { hooks } = hooksFor(store);
    const m = await mountGarden(store, hooks);
    expect(sproutShown(m)).toBe(true);
    expect(grownShown(m)).toBe(false);
    m.tapAt(patchPoint().x, patchPoint().y);
    m.run();
    expect(sproutShown(m)).toBe(false);
    expect(grownShown(m)).toBe(true);
  });

  it('the garden reports the first watering line once, and the journal gets it once', async () => {
    const store = storeWith({ planted: true, seed: false });
    const journalBefore = store.state.journal.length;
    const { hooks, says } = hooksFor(store);
    const m = await mountGarden(store, hooks);
    says.length = 0;
    m.tapAt(patchPoint().x, patchPoint().y);
    m.run();
    expect(says).toEqual([WATERING_FIRST_LINE]);
    expect(store.state.journal.length - journalBefore).toBe(1);
    expect(store.state.journal[store.state.journal.length - 1]).toBe(WATERING_FIRST_LINE);
  });
});

describe('watered save: entered, reloaded and tapped again', () => {
  it('entering a watered save shows the grown plant and no sprout, with no watering or growing played', async () => {
    const store = storeWith({ planted: true, watered: true, seed: false });
    const { hooks } = hooksFor(store);
    const m = await mountGarden(store, hooks);
    m.run(20);
    expect(grownShown(m)).toBe(true);
    expect(sproutShown(m)).toBe(false);
    expect(waterPlays(m)).toBe(0);
    expect(growPlays(m)).toBe(0);
  });

  it('reloading after watering shows the grown plant and keeps the watered state', async () => {
    const storage = makeStorage();
    const store = storeWith({ planted: true, seed: false, storage });
    const journalBefore = store.state.journal.length;
    {
      const { hooks } = hooksFor(store);
      const m = await mountGarden(store, hooks);
      m.tapAt(patchPoint().x, patchPoint().y);
      m.run();
    }

    const reloaded = createStateStore(storage);
    expect(reloaded.state.watered).toBe(true);
    const { hooks } = hooksFor(reloaded);
    const m = await mountGarden(reloaded, hooks);
    expect(grownShown(m)).toBe(true);
    expect(sproutShown(m)).toBe(false);
    expect(reloaded.state.journal.length - journalBefore).toBe(1);
  });

  it('tapping the grown plant reports the repeat line without watering or growing again', async () => {
    const storage = makeStorage();
    const store = storeWith({ planted: true, watered: true, seed: false, storage });
    const before = structuredClone(store.state);
    const savedBefore = storage.getItem(STORAGE_KEY);
    const { hooks, says } = hooksFor(store);
    const m = await mountGarden(store, hooks);
    says.length = 0;
    m.tapAt(patchPoint().x, patchPoint().y);
    m.run();
    expect(says).toEqual([WATERING_REPEAT_LINE]);
    expect(waterPlays(m)).toBe(0);
    expect(growPlays(m)).toBe(0);
    expect(store.state).toEqual(before);
    expect(storage.getItem(STORAGE_KEY)).toBe(savedBefore);
  });

  it('repeated taps on the grown plant each report the repeat line and change nothing', async () => {
    const store = storeWith({ planted: true, watered: true, seed: false });
    const before = structuredClone(store.state);
    const { hooks, says } = hooksFor(store);
    const m = await mountGarden(store, hooks);
    says.length = 0;
    const p = patchPoint();
    m.tapAt(p.x, p.y);
    m.run();
    m.tapAt(p.x, p.y);
    m.run();
    expect(says.length).toBeGreaterThanOrEqual(2);
    expect(says.every((line) => line === WATERING_REPEAT_LINE)).toBe(true);
    expect(waterPlays(m)).toBe(0);
    expect(growPlays(m)).toBe(0);
    expect(store.state).toEqual(before);
  });
});

describe('repeat taps while watering', () => {
  it('taps during the walk water it once', async () => {
    const store = storeWith({ planted: true, seed: false });
    const journalBefore = store.state.journal.length;
    const { hooks, says, waters } = hooksFor(store);
    const m = await mountGarden(store, hooks);
    says.length = 0;
    const p = patchPoint();
    m.tapAt(p.x, p.y);
    m.run(3);
    m.tapAt(p.x, p.y);
    m.run();
    expect(waters).toHaveLength(1);
    expect(waterPlays(m)).toBe(1);
    expect(store.state.journal.length - journalBefore).toBe(1);
    expect(says).toEqual([WATERING_FIRST_LINE]);
  });

  it('taps during the watering animation add nothing: no second watering and no repeat line', async () => {
    const store = storeWith({ planted: true, seed: false });
    const journalBefore = store.state.journal.length;
    const { hooks, says } = hooksFor(store);
    const m = await mountGarden(store, hooks);
    says.length = 0;
    const p = patchPoint();
    m.tapAt(p.x, p.y);
    m.runUntil(() => waterPlays(m) > 0);
    m.tapAt(p.x, p.y);
    m.tapAt(p.x, p.y);
    m.run();
    expect(waterPlays(m)).toBe(1);
    expect(store.state.journal.length - journalBefore).toBe(1);
    expect(says).toEqual([WATERING_FIRST_LINE]);
  });
});

describe('leaving the garden mid-way', () => {
  it('leaving mid-walk waters nothing and leaves no timers behind', async () => {
    const store = storeWith({ planted: true, seed: false });
    const journalBefore = store.state.journal.length;
    const { hooks, says } = hooksFor(store);
    const m = await mountGarden(store, hooks);
    says.length = 0;
    const p = patchPoint();
    m.tapAt(p.x, p.y);
    m.run(3);
    m.shutdown();
    m.run();
    expect(store.state.watered).toBe(false);
    expect(store.state.journal).toHaveLength(journalBefore);
    expect(says).toHaveLength(0);
    expect(m.clock.live()).toBe(0);
  });

  it('leaving mid-animation leaves the save whole (watered with its journal line, or neither) and says nothing after', async () => {
    const storage = makeStorage();
    const store = storeWith({ planted: true, seed: false, storage });
    const journalBefore = store.state.journal.length;
    const { hooks, says } = hooksFor(store);
    const m = await mountGarden(store, hooks);
    says.length = 0;
    m.tapAt(patchPoint().x, patchPoint().y);
    m.runUntil(() => waterPlays(m) > 0);
    const linesAtLeave = says.length;
    m.shutdown();
    m.run(200);

    const added = store.state.journal.length - journalBefore;
    const none = !store.state.watered && added === 0;
    const all = store.state.watered && added === 1;
    expect(none || all, `half applied: watered ${store.state.watered}, journal +${added}`).toBe(true);
    const saved = loadState(storage);
    expect(saved.watered).toBe(store.state.watered);
    expect(saved.journal).toEqual(store.state.journal);
    expect(says).toHaveLength(linesAtLeave);
    expect(m.clock.live()).toBe(0);
  });
});

describe('watering with reduced motion', () => {
  async function waterOnce(reduce: boolean) {
    const store = storeWith({ planted: true, seed: false });
    const journalBefore = store.state.journal.length;
    const { hooks, says } = hooksFor(store);
    const m = await mountGarden(store, hooks, reduce);
    says.length = 0;
    const p = patchPoint();
    m.tapAt(p.x, p.y);
    m.run();
    return {
      watered: store.state.watered,
      journalAdded: store.state.journal.length - journalBefore,
      lines: [...says],
      grown: grownShown(m),
      sprout: sproutShown(m),
      watering: waterPlays(m),
    };
  }

  it('shows a still result with the same state changes and no watering animation', async () => {
    const normal = await waterOnce(false);
    const reduced = await waterOnce(true);
    expect(normal.watering).toBe(1);
    expect(reduced.watering).toBe(0);
    expect({ ...reduced, watering: undefined }).toEqual({ ...normal, watering: undefined });
    expect(reduced.watered).toBe(true);
    expect(reduced.grown).toBe(true);
    expect(reduced.sprout).toBe(false);
    expect(reduced.journalAdded).toBe(1);
    expect(reduced.lines).toEqual([WATERING_FIRST_LINE]);
  });
});

describe('planting still works on an unplanted patch', () => {
  it('tapping the empty patch with the seed plants it, and does not water', async () => {
    const store = storeWith();
    const { hooks, waters } = hooksFor(store);
    const m = await mountGarden(store, hooks);
    m.tapAt(patchPoint().x, patchPoint().y);
    m.run();
    expect(store.state.patch).toBe('planted');
    expect(seedCount(store.state)).toBe(0);
    expect(sproutShown(m)).toBe(true);
    expect(waters).toHaveLength(0);
    expect(store.state.watered).toBe(false);
    expect(waterPlays(m)).toBe(0);
    expect(grownShown(m)).toBe(false);
  });
});

describe('the plant touch target', () => {
  it('a tap anywhere in a 44 CSS px square centred on the plant waters it, at the smallest real zoom', async () => {
    const zoom = getGardenZoom(260, 146);
    const cx = SOIL_PATCH_AREA.x + SOIL_PATCH_AREA.width / 2;
    const cy = SOIL_PATCH_AREA.y + SOIL_PATCH_AREA.height / 2;
    const half = 22 / zoom - 0.5;
    const corners = [
      [cx - half, cy - half],
      [cx + half, cy - half],
      [cx - half, cy + half],
      [cx + half, cy + half],
      [cx, cy],
    ];
    for (const [x, y] of corners) {
      const store = storeWith({ planted: true, seed: false });
      const { hooks } = hooksFor(store);
      const m = await mountGarden(store, hooks);
      m.tapAt(x, y);
      m.run();
      expect(store.state.watered, `tap at ${x.toFixed(1)}, ${y.toFixed(1)}`).toBe(true);
    }
  });
});
