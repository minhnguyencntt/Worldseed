import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

const SHEETS = ['garden-hens', 'garden-washing', 'garden-leaves', 'garden-clouds', 'garden-shell-glow'];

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
  const mod = await import('./GardenScene');
  const scene: any = new mod.GardenScene();
  const created = new Set<string>();
  const sheets: { key: string; config: any }[] = [];
  const animConfigs: any[] = [];
  const sprites: any[] = [];
  const listeners: { target: string; ev: string; fn: any }[] = [];
  const removed: { target: string; ev: string; fn: any }[] = [];
  const shutdown: (() => void)[] = [];
  const handlers: Record<string, (...a: any[]) => void> = {};
  const registry = new Map<string, unknown>([[mod.GARDEN_HOOKS_KEY, hooks]]);
  Object.assign(scene, {
    load: { image: () => {}, spritesheet: (key: string, _u: string, config: any) => void sheets.push({ key, config }) },
    add: {
      image: () => chain(),
      sprite: (x: number, y: number, key: string) => {
        const s = chain({
          x,
          y,
          key,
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
      on: (ev: string, fn: any) => void listeners.push({ target: 'scale', ev, fn }),
      off: (ev: string, fn: any) => void removed.push({ target: 'scale', ev, fn }),
      gameSize: { width: 640, height: 360 },
      updateBounds: () => {},
    },
    events: {
      on: () => {},
      once: (_ev: string, fn: any) => void shutdown.push(fn),
      off: () => {},
    },
    input: {
      on: (ev: string, fn: any) => {
        handlers[ev] = fn;
        listeners.push({ target: 'input', ev, fn });
      },
      off: (ev: string, fn: any) => void removed.push({ target: 'input', ev, fn }),
      keyboard: { on: () => {}, off: () => {} },
    },
    game: {
      registry: { get: (k: string) => registry.get(k), set: (k: string, v: unknown) => void registry.set(k, v) },
      canvas: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 360 }) },
    },
  });
  const tap = (x: number, y: number) => handlers.pointerdown({ worldX: x, worldY: y });
  const boy = () => sprites.find((s) => String(s.key).startsWith('boy'));
  return { scene, mod, tap, sprites, sheets, animConfigs, listeners, removed, shutdown, boy };
}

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

describe('GardenScene walk to tap', () => {
  it('walks the boy to a tapped spot on the path', async () => {
    const { scene, tap, boy } = await makeScene({});
    scene.create();
    const b = boy();
    expect(b, 'a boy sprite is added').toBeTruthy();
    const start = { x: b.x, y: b.y };
    tap(165, 125);
    scene.update(0, 50);
    expect(Math.hypot(b.x - start.x, b.y - start.y), 'boy has started moving').toBeGreaterThan(0);
    for (let i = 0; i < 600; i++) scene.update(0, 50);
    expect(Math.abs(b.x - 165)).toBeLessThanOrEqual(8);
    expect(Math.abs(b.y - 125)).toBeLessThanOrEqual(8);
  });

  it('does not walk into blocked areas (the cottage wall)', async () => {
    const { scene, tap, boy } = await makeScene({});
    scene.create();
    tap(130, 30);
    for (let i = 0; i < 600; i++) scene.update(0, 50);
    const b = boy();
    const inWall = b.x >= 100 && b.x <= 220 && b.y >= 10 && b.y <= 50;
    expect(inWall).toBe(false);
  });

  it('ignores taps outside the garden', async () => {
    const { scene, tap, boy } = await makeScene({});
    scene.create();
    const b = boy();
    const start = { x: b.x, y: b.y };
    tap(-20, 500);
    for (let i = 0; i < 20; i++) scene.update(0, 50);
    expect({ x: b.x, y: b.y }).toEqual(start);
  });
});

describe('GardenScene door tap', () => {
  it('fires the door event once when the cottage door is tapped', async () => {
    const doors: unknown[] = [];
    const { scene, tap } = await makeScene({ onDoorTap: (...a: unknown[]) => void doors.push(a) });
    scene.create();
    tap(165, 55);
    for (let i = 0; i < 600; i++) scene.update(0, 50);
    expect(doors).toHaveLength(1);
  });

  it('does not fire the door event for a tap on the path', async () => {
    const doors: unknown[] = [];
    const { scene, tap } = await makeScene({ onDoorTap: () => void doors.push(1) });
    scene.create();
    tap(165, 125);
    for (let i = 0; i < 600; i++) scene.update(0, 50);
    expect(doors).toEqual([]);
  });
});

describe('GardenScene animations', () => {
  it('builds looping frame animations from each sprite sheet json and plays them', async () => {
    const { scene, animConfigs, sheets, sprites } = await makeScene({});
    scene.preload();
    scene.create();
    for (const key of SHEETS) {
      expect(sheets.map((s) => s.key), `${key} loaded as a spritesheet`).toContain(key);
    }
    const hens = await import('../art/garden-hens.json');
    const henSheet = sheets.find((s) => s.key === 'garden-hens')!;
    expect(henSheet.config.frameWidth).toBe(hens.frameWidth);
    expect(henSheet.config.frameHeight).toBe(hens.frameHeight);
    const looping = animConfigs.filter((c) => c.repeat === -1);
    expect(looping.length).toBeGreaterThanOrEqual(SHEETS.length);
    for (const key of SHEETS) {
      const s = sprites.find((x) => x.key === key);
      expect(s, `${key} sprite exists`).toBeTruthy();
      expect(s.played.length, `${key} plays`).toBeGreaterThan(0);
    }
  });

  it('holds a still frame under reduced motion: nothing plays', async () => {
    setMotion(true);
    const { scene, sprites } = await makeScene({});
    scene.create();
    for (const key of SHEETS) {
      const s = sprites.find((x) => x.key === key);
      expect(s, `${key} sprite exists`).toBeTruthy();
      expect(s.played, `${key} stays still`).toEqual([]);
    }
  });

  it('under reduced motion the boy still reaches the tapped spot', async () => {
    setMotion(true);
    const { scene, tap, boy } = await makeScene({});
    scene.create();
    tap(165, 125);
    for (let i = 0; i < 5; i++) scene.update(0, 50);
    expect(Math.abs(boy().y - 125)).toBeLessThanOrEqual(8);
  });
});

describe('GardenScene shutdown', () => {
  it('removes the listeners it added', async () => {
    const { scene, listeners, removed, shutdown } = await makeScene({});
    scene.create();
    expect(shutdown.length).toBeGreaterThan(0);
    for (const fn of shutdown) fn();
    for (const l of listeners) {
      expect(removed.some((r) => r.target === l.target && r.ev === l.ev && r.fn === l.fn), `${l.target}:${l.ev} removed`).toBe(true);
    }
  });
});
