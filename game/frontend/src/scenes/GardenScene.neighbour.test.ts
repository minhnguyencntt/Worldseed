import { afterEach, describe, expect, it, vi } from 'vitest';
import { createStateStore, type StateStore } from '../room/gameState';
import { buildGrid, CELL_SIZE } from '../room/walkController';
import { isFree } from '../room/pathfinding';
import { gardenRoom } from '../room/rooms/gardenRoom';
import { GARDEN_EFFECTS, GARDEN_NEIGHBOUR_KEY, NEIGHBOUR_STILL_FRAME } from './gardenAnimations';
import { GATE_AREA, SOIL_PATCH_AREA } from './GardenScene';

// Contract these tests rely on (GardenScene.ts and gardenAnimations.ts):
//  - The neighbour is a GARDEN_EFFECTS entry with key GARDEN_NEIGHBOUR_KEY ('garden-neighbour'), drawn at its
//    x, y anchor (bottom-centre) with its idle loop. Its sprite key contains 'neighbour'.
//  - gardenAnimations exports NEIGHBOUR_STILL_FRAME (the frame the neighbour holds under reduced motion).
//    Under reduced motion the neighbour shows that frame and plays nothing.
//  - Tapping the neighbour's tap area walks the boy to a free cell beside it. When the boy arrives, the garden
//    hook onNeighbourTap fires once. A tap on the neighbour is not a walk to the cottage door, the gate, a hen
//    or the soil patch, and a tap on those does not fire onNeighbourTap.
//  - GardenHooks gains onNeighbourTap?(): void; the hen crow, door and gate hooks behave as before.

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

/** Phaser-free clock: delayed calls and animation completions fire as the test steps time. */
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
  once(ev: string, fn: (...args: any[]) => void) {
    this.handlers.push({ ev, fn, once: true });
    return this;
  }
  on(ev: string, fn: (...args: any[]) => void) {
    this.handlers.push({ ev, fn, once: false });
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

async function mountGarden(store: StateStore, hooks: Record<string, (...args: any[]) => unknown>, reduce = false) {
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
    tapAt: (x: number, y: number) => handlers.pointerdown!({ worldX: x, worldY: y }),
    boy: () => sprites.find((s) => s.key.startsWith('boy'))!,
    neighbour: () => sprites.find((s) => s.key.includes('neighbour'))!,
  };
}

/** A store holding a fresh started game. */
function startedStore(): StateStore {
  const store = createStateStore(makeStorage());
  store.update((s) => {
    s.started = true;
  });
  return store;
}

/** The garden's hooks, with a count of each call. The neighbour hook is the one under test. */
function hooksWithCounts() {
  const calls: Record<string, number> = { onNeighbourTap: 0, onDoorTap: 0, onGateTap: 0, onHenTap: 0 };
  const hooks = {
    onNeighbourTap: () => void (calls.onNeighbourTap += 1),
    onDoorTap: () => void (calls.onDoorTap += 1),
    onGateTap: () => void (calls.onGateTap += 1),
    onHenTap: () => void (calls.onHenTap += 1),
    onSay: () => {},
  };
  return { hooks, calls };
}

const neighbourEffect = () => GARDEN_EFFECTS.find((e) => e.key === GARDEN_NEIGHBOUR_KEY)!;
const neighbourAnchor = () => ({ x: neighbourEffect().x, y: neighbourEffect().y });
const neighbourSize = () => ({ width: neighbourEffect().data.frameWidth, height: neighbourEffect().data.frameHeight });
/** A point in the middle of the drawn neighbour: well inside its tap area. */
const neighbourCentre = () => ({ x: neighbourAnchor().x, y: neighbourAnchor().y - neighbourSize().height / 2 });
const henCentre = () => {
  const hen = GARDEN_EFFECTS.find((e) => e.key === 'garden-hens')!;
  return { x: hen.x, y: hen.y - hen.data.frameHeight / 2 };
};
const doorPoint = () => ({ ...gardenRoom.objects.find((o) => o.id === 'cottage-door')!.position });
const gatePoint = () => ({ x: GATE_AREA.x + GATE_AREA.width / 2, y: GATE_AREA.y + GATE_AREA.height / 2 });
const patchPoint = () => ({ x: SOIL_PATCH_AREA.x + SOIL_PATCH_AREA.width / 2, y: SOIL_PATCH_AREA.y + SOIL_PATCH_AREA.height / 2 });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the neighbour in the home garden', () => {
  it('plays its idle loop when motion is allowed', async () => {
    const { hooks } = hooksWithCounts();
    const m = await mountGarden(startedStore(), hooks);
    m.run(20);
    expect(m.neighbour().played.some((k) => /neighbour/.test(k))).toBe(true);
  });

  it('holds its still frame and plays nothing under reduced motion', async () => {
    const { hooks } = hooksWithCounts();
    const m = await mountGarden(startedStore(), hooks, true);
    m.run(20);
    expect(m.neighbour().played).toEqual([]);
    expect(m.neighbour().frame).toBe(NEIGHBOUR_STILL_FRAME);
  });

  it('is drawn where the garden effects table places it', async () => {
    const { hooks } = hooksWithCounts();
    const m = await mountGarden(startedStore(), hooks);
    expect(m.neighbour().x).toBe(neighbourAnchor().x);
    expect(m.neighbour().y).toBe(neighbourAnchor().y);
  });

  it('walks the boy to a free spot beside the neighbour when the neighbour is tapped', async () => {
    const { hooks, calls } = hooksWithCounts();
    const m = await mountGarden(startedStore(), hooks);
    m.run(5);
    m.tapAt(neighbourCentre().x, neighbourCentre().y);
    m.runUntil(() => calls.onNeighbourTap > 0);

    const boy = { x: m.boy().x, y: m.boy().y };
    const grid = buildGrid(gardenRoom);
    expect(isFree(grid, { x: Math.floor(boy.x / CELL_SIZE), y: Math.floor(boy.y / CELL_SIZE) }), 'boy stands on a free cell').toBe(true);

    // The boy stands beside the drawn neighbour: not on it, and within one walk cell of its frame.
    const size = neighbourSize();
    const anchor = neighbourAnchor();
    const left = anchor.x - size.width / 2;
    const right = anchor.x + size.width / 2;
    const top = anchor.y - size.height;
    const onIt = boy.x > left && boy.x < right && boy.y > top && boy.y < anchor.y;
    expect(onIt, 'boy is not on the neighbour').toBe(false);
    expect(boy.x, 'boy is beside the neighbour (x)').toBeGreaterThanOrEqual(left - CELL_SIZE);
    expect(boy.x, 'boy is beside the neighbour (x)').toBeLessThanOrEqual(right + CELL_SIZE);
    expect(boy.y, 'boy is beside the neighbour (y)').toBeGreaterThanOrEqual(top - CELL_SIZE);
    expect(boy.y, 'boy is beside the neighbour (y)').toBeLessThanOrEqual(anchor.y + CELL_SIZE);
  });

  it('fires the arrival hook once, when the boy reaches the neighbour', async () => {
    const { hooks, calls } = hooksWithCounts();
    const m = await mountGarden(startedStore(), hooks);
    m.run(5);
    m.tapAt(neighbourCentre().x, neighbourCentre().y);
    m.runUntil(() => calls.onNeighbourTap > 0);
    expect(calls.onNeighbourTap).toBe(1);
    m.run(60);
    expect(calls.onNeighbourTap).toBe(1);
  });

  it('a second tap on the neighbour while the boy walks still gives one arrival', async () => {
    const { hooks, calls } = hooksWithCounts();
    const m = await mountGarden(startedStore(), hooks);
    m.run(5);
    m.tapAt(neighbourCentre().x, neighbourCentre().y);
    m.run(5);
    m.tapAt(neighbourCentre().x, neighbourCentre().y);
    m.runUntil(() => calls.onNeighbourTap > 0);
    m.run(60);
    expect(calls.onNeighbourTap).toBe(1);
  });

  it.each([
    ['the cottage door', doorPoint, 'onDoorTap'],
    ['the garden gate', gatePoint, 'onGateTap'],
    ['a hen', henCentre, 'onHenTap'],
    ['the soil patch', patchPoint, null],
  ])('a tap on %s does not report the neighbour and still behaves as before', async (_name, at, hook) => {
    const { hooks, calls } = hooksWithCounts();
    const m = await mountGarden(startedStore(), hooks);
    m.run(5);
    const p = at();
    m.tapAt(p.x, p.y);
    m.run(WALK_TICKS);
    expect(calls.onNeighbourTap).toBe(0);
    if (hook) expect(calls[hook], hook).toBe(1);
  });
});
