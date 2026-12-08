import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forestRoom } from '../room/rooms/forestRoom';
import { createStateStore, loadState, type StateStore } from '../room/gameState';
import { FALLEN_LANTERN_LINE, takeSeedBag } from '../room/interactions';
import type { ForestHooks } from './ForestScene';

const labelShows = vi.hoisted(() => [] as unknown[]);

// The exit label is a DOM hint over the scene. It is replaced here so the test can see every label the scene shows.
vi.mock('../ui/exitLabels', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    createExitLabel: () => ({
      show: (v: unknown) => void labelShows.push(v),
      destroy: () => {},
    }),
  };
});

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
const LANTERN_KEY_PART = 'lantern';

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
 * registry, as the winter screen does; the hooks are what main.ts wires to the store and the screens.
 */
async function makeScene(hooks: ForestHooks = {}, store: StateStore = createStateStore(makeStorage())) {
  vi.resetModules();
  const mod = await import('./ForestScene');
  const scene: any = new mod.ForestScene();
  const created = new Set<string>();
  const display: any[] = [];
  const sprites = () => display.filter((d) => d.isSprite);
  const handlers: Record<string, (...a: any[]) => void> = {};
  const inputOn: [string, (...a: any[]) => void][] = [];
  const inputOff: [string, (...a: any[]) => void][] = [];
  const scaleOff: [string, unknown][] = [];
  const tweenAdds: unknown[] = [];
  const graphics = { count: 0 };
  const texts = { count: 0 };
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
        frameArg: frame,
        isSprite: true,
        visible: true,
        destroyed: false,
        played: [] as string[],
        play: (k: string) => {
          if (!created.has(k)) throw new Error(`Missing animation: ${k}`);
          s.played.push(k);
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
      spritesheet: () => {},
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
  const pointer = () => handlers.pointerdown;
  const tap = (x: number, y: number) => handlers.pointerdown({ worldX: x, worldY: y });
  const tapAt = (id: string) => tap(at(id).x, at(id).y);
  const boy = () => sprites().find((s) => String(s.key).includes(BOY_KEY_PART));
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
    pointer,
    boy,
    bagSprite,
    bagShown,
    display,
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
  labelShows.length = 0;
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

describe('ForestScene walking', () => {
  it('walks the boy to open ground and he stands there', async () => {
    const { scene, tap, boy, settle } = await makeScene({}, forestStore());
    scene.create();
    tap(160, 110);
    settle();
    expect(Math.abs(boy().x - 160)).toBeLessThanOrEqual(10);
    expect(Math.abs(boy().y - 110)).toBeLessThanOrEqual(10);
  });

  it('never walks through a blocked area of the forest', async () => {
    const { scene, tap, settle } = await makeScene({}, forestStore());
    scene.create();
    tap(40, 120);
    const path = settle();
    expect(path.some((p) => insideBlocked(p))).toBe(false);
  });

  it('ignores taps outside the forest screen', async () => {
    const { scene, tap, boy } = await makeScene({}, forestStore());
    scene.create();
    const b = boy();
    const start = { x: b.x, y: b.y };
    tap(-20, 500);
    for (let i = 0; i < 20; i++) scene.update(0, 50);
    expect({ x: b.x, y: b.y }).toEqual(start);
  });

  it('plays the walk animation while moving and the idle animation once he arrives', async () => {
    const { scene, tap, boy, settle } = await makeScene({}, forestStore());
    scene.create();
    tap(160, 110);
    scene.update(0, 50);
    expect(boy().played.at(-1)).toMatch(/walk/);
    settle();
    expect(boy().played.at(-1)).toMatch(/idle/);
  });
});

describe('ForestScene seed bag', () => {
  it('shows the seed bag on the forest screen when the boy has not taken it', async () => {
    const { scene, bagShown } = await makeScene({}, forestStore());
    scene.create();
    expect(bagShown()).toBe(true);
  });

  it('walks the boy to the seed bag and takes it once', async () => {
    const store = forestStore();
    const takes: number[] = [];
    const { scene, tapAt, settle, boy } = await makeScene(
      { onTakeSeedBag: () => (takes.push(1), takeSeedBag(store)) },
      store,
    );
    scene.create();
    tapAt('seed-bag');
    settle();
    expect(takes).toHaveLength(1);
    expect(Math.hypot(boy().x - at('seed-bag').x, boy().y - at('seed-bag').y)).toBeLessThan(20);
  });

  it('the seed bag disappears from the screen once it is taken', async () => {
    const store = forestStore();
    const { scene, tapAt, settle, bagShown } = await makeScene({ onTakeSeedBag: () => takeSeedBag(store) }, store);
    scene.create();
    tapAt('seed-bag');
    settle();
    expect(bagShown()).toBe(false);
  });

  it('the seed bag is listed once in the backpack after five taps on it', async () => {
    const store = forestStore();
    const { scene, tapAt, settle } = await makeScene({ onTakeSeedBag: () => takeSeedBag(store) }, store);
    scene.create();
    for (let i = 0; i < 5; i++) {
      tapAt('seed-bag');
      settle();
    }
    expect(bagCount(store)).toBe(1);
  });

  it('does not fire the take hook again on a tap once the bag is gone', async () => {
    const takes: number[] = [];
    const store = forestStore();
    const { scene, tapAt, settle } = await makeScene({ onTakeSeedBag: () => takes.push(1) }, store);
    scene.create();
    tapAt('seed-bag');
    settle();
    tapAt('seed-bag');
    settle();
    expect(takes).toHaveLength(1);
  });

  it('a reload after the pickup keeps the bag taken: the bag is not shown and taking it again adds nothing', async () => {
    const storage = makeStorage();
    const store = forestStore(storage);
    const first = await makeScene({ onTakeSeedBag: () => takeSeedBag(store) }, store);
    first.scene.create();
    first.tapAt('seed-bag');
    first.settle();
    expect(bagCount(store)).toBe(1);

    const reloaded = createStateStore(storage);
    expect(loadState(storage).screen).toBe('forest');
    const second = await makeScene({ onTakeSeedBag: () => takeSeedBag(reloaded) }, reloaded);
    second.scene.create();
    expect(second.bagShown()).toBe(false);
    second.tapAt('seed-bag');
    second.settle();
    expect(bagCount(reloaded)).toBe(1);
  });

  it('shows no hint or highlight on the seed bag: no graphics, no text, no tween', async () => {
    const store = forestStore();
    const { scene, tapAt, settle, graphics, texts, tweenAdds } = await makeScene(
      { onTakeSeedBag: () => takeSeedBag(store) },
      store,
    );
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

describe('ForestScene fallen lantern', () => {
  it('shows the lantern line once when the lantern is tapped', async () => {
    const lines: string[] = [];
    const { scene, tapAt, settle } = await makeScene({ onInspect: (l: string) => void lines.push(l) }, forestStore());
    scene.create();
    tapAt('fallen-lantern');
    settle();
    expect(lines).toEqual([FALLEN_LANTERN_LINE]);
  });

  it('shows the line again on each tap of the lantern (five taps)', async () => {
    const lines: string[] = [];
    const { scene, tapAt, settle } = await makeScene({ onInspect: (l: string) => void lines.push(l) }, forestStore());
    scene.create();
    for (let i = 1; i <= 5; i++) {
      tapAt('fallen-lantern');
      settle();
      expect(lines).toHaveLength(i);
    }
    expect(new Set(lines)).toEqual(new Set([FALLEN_LANTERN_LINE]));
  });

  it('the lantern changes nothing in the saved state', async () => {
    const store = forestStore();
    const { scene, tapAt, settle } = await makeScene({ onInspect: () => {} }, store);
    scene.create();
    const before = structuredClone({ inventory: store.state.inventory, journal: store.state.journal });
    tapAt('fallen-lantern');
    settle();
    expect({ inventory: store.state.inventory, journal: store.state.journal }).toEqual(before);
  });

  it('shows no hint or highlight on the lantern: no graphics, no text, no tween', async () => {
    const { scene, tapAt, settle, graphics, texts, tweenAdds } = await makeScene({ onInspect: () => {} }, forestStore());
    scene.create();
    tapAt('fallen-lantern');
    settle();
    expect(graphics.count).toBe(0);
    expect(texts.count).toBe(0);
    expect(tweenAdds).toEqual([]);
  });
});

describe('ForestScene trail back to the Home Garden', () => {
  it('walks the boy to the trail and fires the trail hook once', async () => {
    const trails: number[] = [];
    const { scene, tapAt, settle, boy } = await makeScene({ onTrailTap: () => void trails.push(1) }, forestStore());
    scene.create();
    tapAt('trail');
    settle();
    expect(trails).toHaveLength(1);
    expect(Math.hypot(boy().x - at('trail').x, boy().y - at('trail').y)).toBeLessThan(20);
  });

  it('the trail gives no line and takes nothing', async () => {
    const lines: string[] = [];
    const store = forestStore();
    const { scene, tapAt, settle } = await makeScene(
      { onInspect: (l: string) => void lines.push(l), onTakeSeedBag: () => takeSeedBag(store), onTrailTap: () => {} },
      store,
    );
    scene.create();
    tapAt('trail');
    settle();
    expect(lines).toEqual([]);
    expect(bagCount(store)).toBe(0);
  });

  it('shows no label or hint on the trail', async () => {
    const { scene, tapAt, settle } = await makeScene({ onTrailTap: () => {} }, forestStore());
    scene.create();
    tapAt('trail');
    settle();
    expect(labelShows.filter((v) => v !== null && v !== undefined)).toEqual([]);
  });

  it('fires the trail hook once per tap when the boy already stands on the trail (five taps)', async () => {
    const trails: number[] = [];
    const { scene, tapAt, settle } = await makeScene({ onTrailTap: () => void trails.push(1) }, forestStore());
    scene.create();
    tapAt('trail');
    settle();
    trails.length = 0;
    for (let i = 1; i <= 5; i++) {
      tapAt('trail');
      settle();
      expect(trails).toHaveLength(i);
    }
  });

  it('a tap elsewhere mid-walk cancels the trail', async () => {
    const trails: number[] = [];
    const { scene, tapAt, tap, settle } = await makeScene({ onTrailTap: () => void trails.push(1) }, forestStore());
    scene.create();
    tapAt('trail');
    for (let i = 0; i < 3; i++) scene.update(0, 50);
    tap(160, 100);
    settle();
    expect(trails).toHaveLength(0);
  });
});

describe('ForestScene reload', () => {
  it('a saved forest resumes on the forest at the saved position, not the spawn', async () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    const saved = { x: 170, y: 100 };
    store.update((s) => {
      s.started = true;
      s.screen = 'forest';
      s.position = { ...saved };
      s.facing = 'up';
    });
    const reloaded = createStateStore(storage);
    const { scene, boy } = await makeScene({}, reloaded);
    scene.create();
    expect(Math.abs(boy().x - saved.x)).toBeLessThanOrEqual(10);
    expect(Math.abs(boy().y - saved.y)).toBeLessThanOrEqual(10);
  });

  it('a saved forest with the bag taken shows no bag and no second bag', async () => {
    const storage = makeStorage();
    const store = forestStore(storage);
    takeSeedBag(store);
    const reloaded = createStateStore(storage);
    const { scene, bagShown } = await makeScene({}, reloaded);
    scene.create();
    expect(bagShown()).toBe(false);
    expect(bagCount(reloaded)).toBe(1);
  });
});

describe('ForestScene leaving', () => {
  it('turns off every input and resize listener it turned on', async () => {
    const { scene, inputOn, inputOff, scaleOff, shutdown } = await makeScene({}, forestStore());
    scene.create();
    expect(inputOn.length).toBeGreaterThan(0);
    shutdown();
    for (const [ev, fn] of inputOn) {
      expect(inputOff.some(([e, f]) => e === ev && f === fn), `${ev} listener is removed`).toBe(true);
    }
    expect(scaleOff.some(([ev]) => ev === 'resize')).toBe(true);
  });

  it('destroys every object it drew on the forest screen', async () => {
    const { scene, display, shutdown } = await makeScene({}, forestStore());
    scene.create();
    expect(display.length).toBeGreaterThan(0);
    shutdown();
    expect(display.every((d) => d.destroyed === true)).toBe(true);
  });

  it('a pointer tap after leaving fires no hook and walks no one', async () => {
    const trails: number[] = [];
    const lines: string[] = [];
    const { scene, pointer, boy, settle, shutdown } = await makeScene(
      { onTrailTap: () => void trails.push(1), onInspect: (l: string) => void lines.push(l) },
      forestStore(),
    );
    scene.create();
    const old = pointer();
    const start = { x: boy().x, y: boy().y };
    shutdown();
    old({ worldX: at('trail').x, worldY: at('trail').y });
    settle();
    expect(trails).toEqual([]);
    expect(lines).toEqual([]);
    expect({ x: boy().x, y: boy().y }).toEqual(start);
  });

  it('leaving while walking to the bag does not take the bag later', async () => {
    const store = forestStore();
    const takes: number[] = [];
    const { scene, tapAt, settle, shutdown } = await makeScene({ onTakeSeedBag: () => (takes.push(1), takeSeedBag(store)) }, store);
    scene.create();
    tapAt('seed-bag');
    for (let i = 0; i < 3; i++) scene.update(0, 50);
    shutdown();
    settle();
    expect(takes).toEqual([]);
    expect(bagCount(store)).toBe(0);
  });
});

describe('ForestScene reduced motion', () => {
  it('keeps the boy on a still frame and he still reaches the tapped spot', async () => {
    setMotion(true);
    const { scene, tapAt, boy, settle } = await makeScene({}, forestStore());
    scene.create();
    tapAt('fallen-lantern');
    settle();
    expect(boy().played).toEqual([]);
    expect(Math.hypot(boy().x - at('fallen-lantern').x, boy().y - at('fallen-lantern').y)).toBeLessThan(20);
  });
});
