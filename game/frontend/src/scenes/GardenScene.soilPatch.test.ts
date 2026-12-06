import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createDefaultState, createStateStore, loadState, type StateStore, type GameState } from '../room/gameState';
import { createItem, SOIL_PATCH_PLACE, useItem } from '../room/items';
import { gardenRoom } from '../room/rooms/gardenRoom';
import { doorHitArea } from '../room/doorHitArea';
import { henHitArea } from '../room/henHitAreas';
import { GARDEN_EFFECTS } from './gardenAnimations';
import { SOIL_PATCH_AREA, getGardenZoom } from './GardenScene';

// Contract for the soil patch in the home garden (what these tests rely on):
//  - gardenRoom has an object with id 'soil-patch'; tapping its position is a tap on the patch.
//  - GardenScene exports SOIL_PATCH_AREA, the patch's touch rectangle in garden (art) pixels.
//  - GardenHooks gains onSay(line) (the boy's line) and onPlant(): boolean (applies the planting
//    to the shared state and saves it; true when the seed was planted).
//  - GardenScene.plantAtPatch() is the one plant-at-patch action: a patch tap and the inventory both call it.
//  - Planting plays an animation whose key contains 'plant'; the sprout is a sprite whose key contains 'sprout'.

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
  const sheets: { key: string; config: any }[] = [];
  const shutdownFns: (() => void)[] = [];
  const handlers: Record<string, (p: { worldX: number; worldY: number }) => void> = {};
  const registry = new Map<string, unknown>([
    [mod.GARDEN_HOOKS_KEY, hooks],
    [mod.GARDEN_STATE_KEY, store.state],
  ]);
  Object.assign(scene, {
    load: {
      image: () => {},
      spritesheet: (key: string, _url: string, config: unknown) => void sheets.push({ key, config }),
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
    sheets,
    run,
    runUntil,
    shutdown: () => {
      for (const fn of shutdownFns) fn();
    },
    tapAt: (x: number, y: number) => handlers.pointerdown!({ worldX: x, worldY: y }),
    hoverAt: (x: number, y: number) => handlers.pointermove?.({ worldX: x, worldY: y }),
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

const seedCount = (s: GameState) => s.inventory.filter((i) => i.id === 'seed').length;
const isPlantingLine = (line: string) => /plant/i.test(line) && /patch/i.test(line);
const plantingPlayed = (m: Mount) => m.sprites.some((s) => s.played.some((k) => /plant/i.test(k)));
const sproutShown = (m: Mount) => m.sprites.some((s) => /sprout/i.test(s.key) && s.visible && s.alpha > 0);

/** A store holding a fresh game, with the seed or the patch changed as asked. The boy holds the seed unless told otherwise. */
function storeWith(options: { seed?: boolean; planted?: boolean; storage?: ReturnType<typeof makeStorage> } = {}): StateStore {
  const store = createStateStore(options.storage ?? makeStorage());
  store.update((s) => {
    if (options.seed === false) s.inventory = [];
    else s.inventory.push(createItem('seed'));
    if (options.planted) s.patch = 'planted';
  });
  return store;
}

/** The garden's hooks: the boy's lines, the gate tap, and the one plant action backed by the real item rule and store. */
function hooksFor(store: StateStore, options: { plant?: boolean } = {}) {
  const says: string[] = [];
  const gateTaps: number[] = [];
  const hooks: Hooks = {
    onSay: (line: string) => void says.push(line),
    onGateTap: () => void gateTaps.push(1),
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
  return { hooks, says, gateTaps };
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

describe('soil patch: the boy\'s line on arrival', () => {
  it('says he could plant the seed at the patch when he arrives holding it', async () => {
    const store = storeWith();
    const { hooks, says } = hooksFor(store);
    await mountGarden(store, hooks);
    expect(says.some(isPlantingLine)).toBe(true);
  });

  it('says nothing about planting when he holds no seed', async () => {
    const store = storeWith({ seed: false });
    const { hooks, says } = hooksFor(store);
    await mountGarden(store, hooks);
    expect(says.some(isPlantingLine)).toBe(false);
  });

  it('says nothing about planting once the patch is planted', async () => {
    const store = storeWith({ planted: true });
    const { hooks, says } = hooksFor(store);
    await mountGarden(store, hooks);
    expect(says.some(isPlantingLine)).toBe(false);
  });
});

describe('soil patch: tapping with the seed', () => {
  it('walks him to the patch first; the seed stays in hand until he arrives', async () => {
    const store = storeWith();
    const { hooks } = hooksFor(store);
    const m = await mountGarden(store, hooks);
    const p = patchPoint();
    const boy = m.boy();
    const before = Math.hypot(boy.x - p.x, boy.y - p.y);
    m.tapAt(p.x, p.y);
    m.run(3);
    expect(Math.hypot(boy.x - p.x, boy.y - p.y)).toBeLessThan(before);
    expect(seedCount(store.state)).toBe(1);
    expect(plantingPlayed(m)).toBe(false);
  });

  it('plants it: the planting effect plays, the seed goes, the sprout shows, one line and one journal entry', async () => {
    const store = storeWith();
    const journalBefore = store.state.journal.length;
    const { hooks, says } = hooksFor(store);
    const m = await mountGarden(store, hooks);
    says.length = 0;
    const p = patchPoint();
    m.tapAt(p.x, p.y);
    m.run();
    expect(store.state.patch).toBe('planted');
    expect(seedCount(store.state)).toBe(0);
    expect(plantingPlayed(m)).toBe(true);
    expect(sproutShown(m)).toBe(true);
    expect(says).toHaveLength(1);
    expect(says[0].trim().length).toBeGreaterThan(0);
    expect(store.state.journal.length - journalBefore).toBe(1);
    expect(store.state.journal[store.state.journal.length - 1]).toMatch(/seed|plant/i);
    expect(Math.hypot(m.boy().x - p.x, m.boy().y - p.y)).toBeLessThanOrEqual(40);
  });
});

describe('soil patch: tapping without the seed or on a planted patch', () => {
  it('with no seed, a tap on the empty patch shows only its description and changes nothing', async () => {
    const store = storeWith({ seed: false });
    const journalBefore = store.state.journal.length;
    const { hooks, says } = hooksFor(store);
    const m = await mountGarden(store, hooks);
    says.length = 0;
    m.tapAt(patchPoint().x, patchPoint().y);
    m.run();
    expect(says).toEqual([patchObject().inspect]);
    expect(store.state.patch).toBe('empty');
    expect(store.state.journal).toHaveLength(journalBefore);
    expect(plantingPlayed(m)).toBe(false);
    expect(sproutShown(m)).toBe(false);
  });

  it('with the patch planted and a seed in hand, a tap shows only the planted description and keeps the seed', async () => {
    const store = storeWith({ planted: true });
    const journalBefore = store.state.journal.length;
    const { hooks, says } = hooksFor(store);
    const m = await mountGarden(store, hooks);
    says.length = 0;
    m.tapAt(patchPoint().x, patchPoint().y);
    m.run();
    expect(says).toHaveLength(1);
    expect(says[0].trim().length).toBeGreaterThan(0);
    expect(says[0]).not.toBe(patchObject().inspect);
    expect(seedCount(store.state)).toBe(1);
    expect(store.state.journal).toHaveLength(journalBefore);
    expect(plantingPlayed(m)).toBe(false);
  });

  it('with no seed and a planted patch, a tap shows only the planted description', async () => {
    const store = storeWith({ seed: false, planted: true });
    const journalBefore = store.state.journal.length;
    const { hooks, says } = hooksFor(store);
    const m = await mountGarden(store, hooks);
    says.length = 0;
    m.tapAt(patchPoint().x, patchPoint().y);
    m.run();
    expect(says).toHaveLength(1);
    expect(says[0]).not.toBe(patchObject().inspect);
    expect(store.state.patch).toBe('planted');
    expect(store.state.journal).toHaveLength(journalBefore);
    expect(plantingPlayed(m)).toBe(false);
  });
});

describe('soil patch: double taps and repeated inventory calls plant once', () => {
  it('a second tap during the walk does not plant a second time', async () => {
    const store = storeWith();
    const journalBefore = store.state.journal.length;
    const { hooks, says } = hooksFor(store);
    const m = await mountGarden(store, hooks);
    says.length = 0;
    const p = patchPoint();
    m.tapAt(p.x, p.y);
    m.run(3);
    m.tapAt(p.x, p.y);
    m.run();
    expect(store.state.journal.length - journalBefore).toBe(1);
    expect(seedCount(store.state)).toBe(0);
    expect(says).toHaveLength(1);
  });

  it('taps during the planting effect do not plant again', async () => {
    const store = storeWith();
    const journalBefore = store.state.journal.length;
    const { hooks, says } = hooksFor(store);
    const m = await mountGarden(store, hooks);
    says.length = 0;
    const p = patchPoint();
    m.tapAt(p.x, p.y);
    m.runUntil(() => plantingPlayed(m));
    expect(plantingPlayed(m)).toBe(true);
    m.tapAt(p.x, p.y);
    m.tapAt(p.x, p.y);
    m.run();
    expect(store.state.journal.length - journalBefore).toBe(1);
    expect(seedCount(store.state)).toBe(0);
    expect(says).toHaveLength(1);
  });

  it('repeated calls to the plant action (the inventory) plant once', async () => {
    const store = storeWith();
    const journalBefore = store.state.journal.length;
    const { hooks, says } = hooksFor(store);
    const m = await mountGarden(store, hooks);
    says.length = 0;
    (m.scene as any).plantAtPatch();
    (m.scene as any).plantAtPatch();
    (m.scene as any).plantAtPatch();
    m.run();
    expect(store.state.patch).toBe('planted');
    expect(store.state.journal.length - journalBefore).toBe(1);
    expect(seedCount(store.state)).toBe(0);
    expect(says).toHaveLength(1);
  });
});

describe('soil patch: leaving the garden mid-way', () => {
  it('leaving mid-walk plants nothing and leaves no timers behind', async () => {
    const store = storeWith();
    const journalBefore = store.state.journal.length;
    const { hooks, says } = hooksFor(store);
    const m = await mountGarden(store, hooks);
    says.length = 0;
    const p = patchPoint();
    m.tapAt(p.x, p.y);
    m.run(3);
    m.shutdown();
    m.run();
    expect(store.state.patch).toBe('empty');
    expect(seedCount(store.state)).toBe(1);
    expect(store.state.journal).toHaveLength(journalBefore);
    expect(says).toHaveLength(0);
    expect(m.clock.live()).toBe(0);
  });

  it('leaving mid-effect leaves the save whole (all of the planting or none) and says nothing after', async () => {
    const storage = makeStorage();
    const store = storeWith({ storage });
    const journalBefore = store.state.journal.length;
    const { hooks, says } = hooksFor(store);
    const m = await mountGarden(store, hooks);
    says.length = 0;
    const p = patchPoint();
    m.tapAt(p.x, p.y);
    m.runUntil(() => plantingPlayed(m));
    expect(plantingPlayed(m)).toBe(true);
    const linesAtLeave = says.length;
    m.shutdown();
    m.run(200);

    const added = store.state.journal.length - journalBefore;
    const none = seedCount(store.state) === 1 && store.state.patch === 'empty' && added === 0;
    const all = seedCount(store.state) === 0 && store.state.patch === 'planted' && added === 1;
    expect(none || all, `half applied: seeds ${seedCount(store.state)}, patch ${store.state.patch}, journal +${added}`).toBe(true);
    const saved = loadState(storage);
    expect(saved.patch).toBe(store.state.patch);
    expect(seedCount(saved)).toBe(seedCount(store.state));
    expect(says).toHaveLength(linesAtLeave);
    expect(m.clock.live()).toBe(0);
  });

  it('tapping elsewhere mid-walk cancels the planting and keeps the seed', async () => {
    const store = storeWith();
    const { hooks } = hooksFor(store);
    const m = await mountGarden(store, hooks);
    const p = patchPoint();
    m.tapAt(p.x, p.y);
    m.run(3);
    m.tapAt(165, 125);
    m.run();
    expect(store.state.patch).toBe('empty');
    expect(seedCount(store.state)).toBe(1);
    expect(plantingPlayed(m)).toBe(false);
  });
});

describe('soil patch: survives a reload', () => {
  it('the planted state, removed seed, sprout and single journal entry are there after a reload', async () => {
    const storage = makeStorage();
    const store = storeWith({ storage });
    const journalBefore = store.state.journal.length;
    {
      const { hooks } = hooksFor(store);
      const m = await mountGarden(store, hooks);
      m.tapAt(patchPoint().x, patchPoint().y);
      m.run();
    }

    const saved = loadState(storage);
    expect(saved.patch).toBe('planted');
    expect(seedCount(saved)).toBe(0);
    expect(saved.journal.length - journalBefore).toBe(1);

    const reloaded = createStateStore(storage);
    const { hooks, says } = hooksFor(reloaded);
    const m = await mountGarden(reloaded, hooks);
    expect(sproutShown(m)).toBe(true);
    expect(says.some(isPlantingLine)).toBe(false);
    says.length = 0;
    m.tapAt(patchPoint().x, patchPoint().y);
    m.run();
    expect(plantingPlayed(m)).toBe(false);
    expect(seedCount(reloaded.state)).toBe(0);
    expect(reloaded.state.journal.length - journalBefore).toBe(1);
    expect(says).toHaveLength(1);
  });

  it('before planting there is no sprout in the garden', async () => {
    const store = storeWith();
    const { hooks } = hooksFor(store);
    const m = await mountGarden(store, hooks);
    expect(sproutShown(m)).toBe(false);
  });
});

describe('soil patch: reduced motion', () => {
  async function plantOnce(reduce: boolean) {
    const store = storeWith();
    const journalBefore = store.state.journal.length;
    const { hooks, says } = hooksFor(store);
    const m = await mountGarden(store, hooks, reduce);
    says.length = 0;
    const p = patchPoint();
    m.tapAt(p.x, p.y);
    m.run();
    return {
      seeds: seedCount(store.state),
      patch: store.state.patch,
      journalAdded: store.state.journal.length - journalBefore,
      lines: says.length,
      sprout: sproutShown(m),
      planting: plantingPlayed(m),
    };
  }

  it('shows a still result with the same state changes and no planting animation', async () => {
    const normal = await plantOnce(false);
    const reduced = await plantOnce(true);
    expect(normal.planting).toBe(true);
    expect(reduced.planting).toBe(false);
    expect({ ...reduced, planting: undefined }).toEqual({ ...normal, planting: undefined });
    expect(reduced.sprout).toBe(true);
    expect(reduced.seeds).toBe(0);
    expect(reduced.journalAdded).toBe(1);
    expect(reduced.lines).toBe(1);
  });
});

describe('soil patch: hover and other taps', () => {
  it('hovering over the patch shows no guidance and changes nothing', async () => {
    const store = storeWith();
    const journalBefore = store.state.journal.length;
    const { hooks, says } = hooksFor(store);
    const m = await mountGarden(store, hooks);
    says.length = 0;
    m.hoverAt(patchPoint().x, patchPoint().y);
    m.run(20);
    expect(says).toHaveLength(0);
    expect(seedCount(store.state)).toBe(1);
    expect(store.state.journal).toHaveLength(journalBefore);
  });

  it('tapping the gate with the seed does not plant the patch', async () => {
    const store = storeWith();
    const { hooks, gateTaps } = hooksFor(store);
    const m = await mountGarden(store, hooks);
    m.tapAt(160, 170);
    m.run();
    expect(gateTaps).toHaveLength(1);
    expect(store.state.patch).toBe('empty');
    expect(seedCount(store.state)).toBe(1);
  });
});

describe('soil patch: without a plant action (the outside view)', () => {
  it('a tap with the seed changes nothing and shows no sprout', async () => {
    const store = storeWith();
    const { hooks } = hooksFor(store, { plant: false });
    const m = await mountGarden(store, hooks);
    m.tapAt(patchPoint().x, patchPoint().y);
    m.run();
    expect(store.state.patch).toBe('empty');
    expect(seedCount(store.state)).toBe(1);
    expect(sproutShown(m)).toBe(false);
  });
});

describe('soil patch: touch target and layout', () => {
  const overlaps = (
    a: { x: number; y: number; width: number; height: number },
    b: { x: number; y: number; width: number; height: number },
  ) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

  it('the touch area holds the patch position', () => {
    const p = patchPoint();
    const a = SOIL_PATCH_AREA;
    expect(p.x).toBeGreaterThanOrEqual(a.x);
    expect(p.x).toBeLessThanOrEqual(a.x + a.width);
    expect(p.y).toBeGreaterThanOrEqual(a.y);
    expect(p.y).toBeLessThanOrEqual(a.y + a.height);
  });

  it('the touch area is at least 44 CSS px across at the smallest real garden zoom (260 CSS px wide canvas on a 320x568 phone)', () => {
    const zoom = getGardenZoom(260, 146);
    expect(SOIL_PATCH_AREA.width * zoom).toBeGreaterThanOrEqual(44);
    expect(SOIL_PATCH_AREA.height * zoom).toBeGreaterThanOrEqual(44);
  });

  it('the touch area overlaps neither the gate, the cottage door nor the hens', () => {
    const gate = { x: 144, y: 160, width: 32, height: 20 };
    const door = gardenRoom.objects.find((o) => o.id === 'cottage-door')!;
    const hen = GARDEN_EFFECTS.find((e) => e.key === 'garden-hens')!;
    const henRect = henHitArea({ x: hen.x, y: hen.y }, { width: hen.data.frameWidth, height: hen.data.frameHeight });
    expect(overlaps(SOIL_PATCH_AREA, gate), 'gate').toBe(false);
    expect(overlaps(SOIL_PATCH_AREA, doorHitArea(door.position)), 'door').toBe(false);
    expect(overlaps(SOIL_PATCH_AREA, henRect), 'hens').toBe(false);
  });

  it('the planting and sprout sheets are the ticket 1 art at its frame sizes', async () => {
    const store = storeWith();
    const { hooks } = hooksFor(store);
    const m = await mountGarden(store, hooks);
    const planting = JSON.parse(readFileSync(resolve(__dirname, '../art/garden-planting.json'), 'utf8'));
    const sprout = JSON.parse(readFileSync(resolve(__dirname, '../art/garden-sprout.json'), 'utf8'));
    const plantSheet = m.sheets.find((s) => /plant/i.test(s.key));
    const sproutSheet = m.sheets.find((s) => /sprout/i.test(s.key));
    expect(plantSheet, 'planting sheet loaded').toBeTruthy();
    expect(sproutSheet, 'sprout sheet loaded').toBeTruthy();
    expect(plantSheet!.config.frameWidth).toBe(planting.frameWidth);
    expect(plantSheet!.config.frameHeight).toBe(planting.frameHeight);
    expect(sproutSheet!.config.frameWidth).toBe(sprout.frameWidth);
    expect(sproutSheet!.config.frameHeight).toBe(sprout.frameHeight);
  });
});
