import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { winterRoom } from '../room/rooms/winterRoom';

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

const EFFECT_KEYS = ['winter-snow', 'winter-lights', 'winter-smoke', 'winter-star'];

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
  const mod = await import('./WinterScene');
  const scene: any = new mod.WinterScene();
  const created = new Set<string>();
  const sheets: { key: string; config: any }[] = [];
  const animConfigs: any[] = [];
  const sprites: any[] = [];
  const handlers: Record<string, (...a: any[]) => void> = {};
  const registry = new Map<string, unknown>([[mod.WINTER_HOOKS_KEY, hooks]]);
  Object.assign(scene, {
    load: {
      image: () => {},
      spritesheet: (key: string, _u: string, config: any) => void sheets.push({ key, config }),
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
  const boy = () => sprites.find((s) => String(s.key).startsWith('winter-boy'));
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
  return { scene, mod, tap, sprites, sheets, animConfigs, boy, effects, settle };
}

function setMotion(reduce: boolean) {
  const mql = { matches: reduce, addEventListener: () => {}, removeEventListener: () => {} };
  const matchMedia = vi.fn(() => mql);
  const storage = makeStorage();
  vi.stubGlobal('window', { matchMedia, localStorage: storage });
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('matchMedia', matchMedia);
}

/** True when a point lies strictly inside one of the winter room's blocked areas. */
function insideBlocked(p: { x: number; y: number }) {
  return winterRoom.blocked.some(
    (r) => p.x > r.x && p.x < r.x + r.width && p.y > r.y && p.y < r.y + r.height,
  );
}

const inspectLine = (id: string) => {
  const o = winterRoom.objects.find((obj) => obj.id === id);
  if (!o) throw new Error(`winter room has no ${id} object`);
  return o.inspect;
};

beforeEach(() => {
  setMotion(false);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('WinterScene walking', () => {
  it('walks the boy to open ground and he stands there', async () => {
    const { scene, tap, boy, settle } = await makeScene({});
    scene.create();
    tap(135, 110);
    settle();
    const b = boy();
    expect(Math.abs(b.x - 135)).toBeLessThanOrEqual(8);
    expect(Math.abs(b.y - 110)).toBeLessThanOrEqual(8);
  });

  it('walks around the pond rather than through it', async () => {
    const { scene, tap, settle } = await makeScene({});
    scene.create();
    tap(135, 110);
    const path = settle();
    expect(path.some((p) => insideBlocked(p))).toBe(false);
  });

  it('does not walk into the cottage wall', async () => {
    const { scene, tap, settle } = await makeScene({});
    scene.create();
    tap(130, 30);
    const path = settle();
    expect(path.some((p) => insideBlocked(p))).toBe(false);
  });

  it('ignores taps outside the winter room', async () => {
    const { scene, tap, boy } = await makeScene({});
    scene.create();
    const b = boy();
    const start = { x: b.x, y: b.y };
    tap(-20, 500);
    for (let i = 0; i < 20; i++) scene.update(0, 50);
    expect({ x: b.x, y: b.y }).toEqual(start);
  });

  it('plays the walk animation while moving and the idle animation once he arrives', async () => {
    const { scene, tap, boy, settle } = await makeScene({});
    scene.create();
    tap(135, 110);
    scene.update(0, 50);
    expect(boy().played.at(-1)).toContain('-walk-');
    settle();
    expect(boy().played.at(-1)).toContain('-idle-');
  });

  it('builds walk and idle animations for all four directions', async () => {
    const { scene, animConfigs } = await makeScene({});
    scene.create();
    const keys = animConfigs.map((c) => c.key);
    for (const dir of ['down', 'left', 'right', 'up']) {
      expect(keys).toContain(`winter-boy-idle-${dir}`);
      expect(keys).toContain(`winter-boy-walk-${dir}`);
    }
  });
});

describe('WinterScene inspecting', () => {
  it('shows the tree line once when the tree is tapped', async () => {
    const lines: string[] = [];
    const { scene, tap, settle } = await makeScene({ onInspect: (l: string) => void lines.push(l) });
    scene.create();
    tap(65, 80);
    settle();
    expect(lines).toEqual([inspectLine('tree')]);
  });

  it('shows the snowman line when the snowman is tapped', async () => {
    const lines: string[] = [];
    const { scene, tap, settle } = await makeScene({ onInspect: (l: string) => void lines.push(l) });
    scene.create();
    tap(258, 122);
    settle();
    expect(lines).toEqual([inspectLine('snowman')]);
  });

  it('shows the presents line when the presents are tapped', async () => {
    const lines: string[] = [];
    const { scene, tap, settle } = await makeScene({ onInspect: (l: string) => void lines.push(l) });
    scene.create();
    tap(80, 128);
    settle();
    expect(lines).toEqual([inspectLine('presents')]);
  });

  it('does not fire the door or an inspect line for open ground', async () => {
    const lines: string[] = [];
    const doors: unknown[] = [];
    const { scene, tap, settle } = await makeScene({
      onInspect: (l: string) => void lines.push(l),
      onDoorTap: () => void doors.push(1),
    });
    scene.create();
    tap(135, 110);
    settle();
    expect(lines).toEqual([]);
    expect(doors).toEqual([]);
  });
});

describe('WinterScene door', () => {
  it('fires the door event once when the cottage door is tapped', async () => {
    const doors: unknown[] = [];
    const lines: unknown[] = [];
    const { scene, tap, settle } = await makeScene({
      onDoorTap: () => void doors.push(1),
      onInspect: (l: unknown) => void lines.push(l),
    });
    scene.create();
    tap(160, 95);
    settle();
    expect(doors).toHaveLength(1);
    expect(lines).toHaveLength(0);
  });

  it('fires once per tap when the boy already stands at the door (five taps)', async () => {
    const doors: unknown[] = [];
    const { scene, tap, settle } = await makeScene({ onDoorTap: () => void doors.push(1) });
    scene.create();
    for (let i = 1; i <= 5; i++) {
      tap(160, 95);
      settle();
      expect(doors).toHaveLength(i);
    }
  });

  it('walks the boy to the door from far away and then fires once', async () => {
    const doors: unknown[] = [];
    const { scene, tap, boy, settle } = await makeScene({ onDoorTap: () => void doors.push(1) });
    scene.create();
    const door = winterRoom.objects.find((o) => o.id === 'door')!;
    tap(165, 170);
    settle();
    expect(doors).toHaveLength(1);
    expect(Math.abs(boy().x - door.position.x)).toBeLessThanOrEqual(8);
    expect(Math.abs(boy().y - door.position.y)).toBeLessThanOrEqual(8);
  });
});

describe('WinterScene gate', () => {
  // The winter garden gate, in the bottom-centre of the scene (the art's gate at about x=160, y=170).
  const GATE = { x: 160, y: 170 };
  const run = (scene: any, n = 600) => {
    for (let i = 0; i < n; i++) scene.update(0, 50);
  };

  it('walks the boy to the gate from far away and fires onGateTap once, never onDoorTap', async () => {
    const gates: number[] = [];
    const doors: number[] = [];
    const { scene, tap, boy } = await makeScene({
      onGateTap: () => void gates.push(1),
      onDoorTap: () => void doors.push(1),
    });
    scene.create();
    tap(GATE.x, GATE.y);
    scene.update(0, 50);
    expect(gates).toHaveLength(0);
    run(scene);
    expect(Math.hypot(boy().x - GATE.x, boy().y - GATE.y)).toBeLessThan(10);
    expect(gates).toHaveLength(1);
    expect(doors).toHaveLength(0);
  });

  it('fires onGateTap once per tap when the boy already stands at the gate (five taps)', async () => {
    const gates: number[] = [];
    const doors: number[] = [];
    const { scene, tap, boy } = await makeScene({
      onGateTap: () => void gates.push(1),
      onDoorTap: () => void doors.push(1),
    });
    scene.create();
    tap(GATE.x, GATE.y);
    run(scene);
    gates.length = 0;
    for (let i = 1; i <= 5; i++) {
      tap(GATE.x, GATE.y);
      run(scene);
      expect(gates).toHaveLength(i);
    }
    expect(doors).toHaveLength(0);
    expect(Math.hypot(boy().x - GATE.x, boy().y - GATE.y)).toBeLessThan(10);
  });

  it('tapping elsewhere mid-walk cancels the gate arrival', async () => {
    const gates: number[] = [];
    const { scene, tap } = await makeScene({ onGateTap: () => void gates.push(1) });
    scene.create();
    tap(GATE.x, GATE.y);
    run(scene, 3);
    tap(135, 110);
    run(scene);
    expect(gates).toHaveLength(0);
  });

  it('gate taps do not affect later door taps', async () => {
    const gates: number[] = [];
    const doors: number[] = [];
    const { scene, tap } = await makeScene({
      onGateTap: () => void gates.push(1),
      onDoorTap: () => void doors.push(1),
    });
    scene.create();
    tap(GATE.x, GATE.y);
    run(scene);
    tap(160, 95);
    run(scene);
    expect(gates).toHaveLength(1);
    expect(doors).toHaveLength(1);
  });
});

describe('WinterScene reduced motion', () => {
  it('holds every effect sprite on a still frame and never plays it', async () => {
    setMotion(true);
    const { scene, effects } = await makeScene({});
    scene.create();
    expect(effects()).toHaveLength(EFFECT_KEYS.length);
    for (const s of effects()) {
      expect(s.played, `${s.key} does not play`).toEqual([]);
      expect(s.frameArg, `${s.key} holds frame 0`).toBe(0);
    }
  });

  it('plays the effect sprites when motion is allowed', async () => {
    const { scene, effects } = await makeScene({});
    scene.create();
    for (const s of effects()) expect(s.played.length, `${s.key} plays`).toBeGreaterThan(0);
  });

  it('keeps the boy on a still frame and he still reaches the tapped spot', async () => {
    setMotion(true);
    const { scene, tap, boy, settle } = await makeScene({});
    scene.create();
    tap(135, 110);
    settle();
    expect(boy().played).toEqual([]);
    expect(Math.abs(boy().x - 135)).toBeLessThanOrEqual(8);
    expect(Math.abs(boy().y - 110)).toBeLessThanOrEqual(8);
  });
});

describe('WinterScene shutdown', () => {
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
