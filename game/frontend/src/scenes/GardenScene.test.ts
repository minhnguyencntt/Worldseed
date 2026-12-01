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
    tap(165, 95);
    for (let i = 0; i < 600; i++) scene.update(0, 50);
    expect(doors).toHaveLength(1);
  });

  it('fires once per tap when the boy already stands at the door (five taps)', async () => {
    const doors: unknown[] = [];
    const { scene, tap } = await makeScene({ onDoorTap: () => void doors.push(1) });
    scene.create();
    for (let i = 1; i <= 5; i++) {
      tap(165, 95);
      for (let j = 0; j < 600; j++) scene.update(0, 50);
      expect(doors).toHaveLength(i);
    }
  });

  it('walks the boy to the door and fires once when he starts far away', async () => {
    const doors: unknown[] = [];
    const { scene, tap, boy } = await makeScene({ onDoorTap: () => void doors.push(1) });
    scene.create();
    tap(165, 170);
    for (let j = 0; j < 600; j++) scene.update(0, 50);
    doors.length = 0;
    tap(165, 95);
    for (let j = 0; j < 600; j++) scene.update(0, 50);
    expect(Math.hypot(boy().x - 165, boy().y - 95)).toBeLessThan(6);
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

describe('GardenScene gate tap', () => {
  const run = (scene: any, n = 600) => {
    for (let i = 0; i < n; i++) scene.update(0, 50);
  };
  const GATE = { x: 160, y: 170 };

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

  it('five taps from far away fire onGateTap five times and onDoorTap zero', async () => {
    const gates: number[] = [];
    const doors: number[] = [];
    const { scene, tap, boy } = await makeScene({
      onGateTap: () => void gates.push(1),
      onDoorTap: () => void doors.push(1),
    });
    scene.create();
    for (let i = 1; i <= 5; i++) {
      tap(165, 105);
      tap(165, 105);
      run(scene);
      tap(GATE.x, GATE.y);
      run(scene);
      expect(gates).toHaveLength(i);
    }
    expect(doors).toHaveLength(0);
    expect(Math.hypot(boy().x - GATE.x, boy().y - GATE.y)).toBeLessThan(10);
  });

  it('five taps while the boy already stands at the gate fire exactly five times', async () => {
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

  it('a new tap while still walking leaves no stale arrival callback', async () => {
    const gates: number[] = [];
    const { scene, tap } = await makeScene({ onGateTap: () => void gates.push(1) });
    scene.create();
    tap(GATE.x, GATE.y);
    run(scene, 3);
    tap(GATE.x, GATE.y); // retap mid-walk
    run(scene);
    expect(gates).toHaveLength(1);
  });

  it('tapping elsewhere mid-walk cancels the gate arrival', async () => {
    const gates: number[] = [];
    const { scene, tap } = await makeScene({ onGateTap: () => void gates.push(1) });
    scene.create();
    tap(GATE.x, GATE.y);
    run(scene, 3);
    tap(165, 120);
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
    tap(165, 95);
    run(scene);
    expect(gates).toHaveLength(1);
    expect(doors).toHaveLength(1);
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

describe('GardenScene animation positions match the art (320x180 art coordinates)', () => {
  const eff = async (key: string) => {
    const { GARDEN_EFFECTS } = await import('./gardenAnimations');
    const e = GARDEN_EFFECTS.find((x) => x.key === key)!;
    return { x: e.x, y: e.y, w: e.data.frameWidth, h: e.data.frameHeight };
  };
  const overlaps = (a: number[], b: number[]) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

  it('hens stand on grass: clear of pond, path, fence, flower bed and cottage', async () => {
    const h = await eff('garden-hens');
    const feet = [h.x - h.w / 4, h.y - 4, h.x + h.w / 4, h.y];
    for (const [name, r] of Object.entries({
      pond: [198, 112, 265, 142],
      path: [146, 95, 168, 180],
      fence: [0, 143, 320, 180],
      flowerBed: [50, 103, 106, 136],
      cottage: [100, 0, 220, 100],
    })) expect(overlaps(feet, r as number[]), `hens feet overlap ${name}`).toBe(false);
    expect(h.x).toBeGreaterThan(0);
    expect(h.x).toBeLessThan(320);
  });

  it('leaves sit over the right oak canopy', async () => {
    const l = await eff('garden-leaves');
    expect(l.x).toBeGreaterThanOrEqual(250);
    expect(l.x).toBeLessThanOrEqual(315);
    expect(l.y).toBeGreaterThanOrEqual(55);
    expect(l.y).toBeLessThanOrEqual(105);
  });

  it('washing and shell glow stay inside the garden art and every effect is inside 320x180', async () => {
    for (const key of ['garden-washing', 'garden-shell-glow', 'garden-hens', 'garden-leaves', 'garden-clouds']) {
      const e = await eff(key);
      expect(e.x - e.w / 2, key).toBeGreaterThanOrEqual(-1);
      expect(e.x + e.w / 2, key).toBeLessThanOrEqual(321);
      expect(e.y - e.h, key).toBeGreaterThanOrEqual(-1);
      expect(e.y, key).toBeLessThanOrEqual(180);
    }
  });

  it('sprites are created at the effect art coordinates, not viewport pixels', async () => {
    const { scene, sprites } = await makeScene({});
    scene.create();
    const { GARDEN_EFFECTS } = await import('./gardenAnimations');
    for (const e of GARDEN_EFFECTS) {
      const s = sprites.find((x: any) => x.key === e.key);
      expect(s.x, e.key).toBe(e.x);
      expect(s.y, e.key).toBe(e.y);
    }
  });
});

describe('GardenScene animation target areas', () => {
  const AREA_FOR: Record<string, string> = {
    'garden-washing': 'washing',
    'garden-shell-glow': 'shellGlow',
    'garden-hens': 'hens',
    'garden-leaves': 'leaves',
  };

  it('names a target area (x, y, width, height) for washing, shellGlow, hens and leaves', async () => {
    const { GARDEN_TARGET_AREAS } = await import('./gardenAnimations');
    for (const name of Object.values(AREA_FOR)) {
      const a = (GARDEN_TARGET_AREAS as any)[name];
      expect(a, `${name} area`).toBeTruthy();
      for (const k of ['x', 'y', 'width', 'height']) expect(Number.isFinite(a[k]), `${name}.${k}`).toBe(true);
      expect(a.width).toBeGreaterThan(0);
      expect(a.height).toBeGreaterThan(0);
    }
  });

  it('keeps each sprite bounds (bottom-centre origin, frame size) inside its target area', async () => {
    const { GARDEN_EFFECTS, GARDEN_TARGET_AREAS } = await import('./gardenAnimations');
    for (const [key, name] of Object.entries(AREA_FOR)) {
      const e = GARDEN_EFFECTS.find((x) => x.key === key)!;
      const a = (GARDEN_TARGET_AREAS as any)[name];
      const left = e.x - e.data.frameWidth / 2;
      const right = e.x + e.data.frameWidth / 2;
      const top = e.y - e.data.frameHeight;
      const bottom = e.y;
      expect(left, `${key} left`).toBeGreaterThanOrEqual(a.x);
      expect(right, `${key} right`).toBeLessThanOrEqual(a.x + a.width);
      expect(top, `${key} top`).toBeGreaterThanOrEqual(a.y);
      expect(bottom, `${key} bottom`).toBeLessThanOrEqual(a.y + a.height);
    }
  });

  it('places the created sprites inside the target areas whatever the canvas scale', async () => {
    const { GARDEN_EFFECTS, GARDEN_TARGET_AREAS } = await import('./gardenAnimations');
    for (const size of [{ width: 320, height: 180 }, { width: 960, height: 540 }]) {
      const { scene, sprites } = await makeScene({});
      scene.scale.gameSize = size;
      scene.create();
      for (const [key, name] of Object.entries(AREA_FOR)) {
        const e = GARDEN_EFFECTS.find((x) => x.key === key)!;
        const a = (GARDEN_TARGET_AREAS as any)[name];
        const s = sprites.find((x: any) => x.key === key);
        expect(s.x - e.data.frameWidth / 2, `${key} left @${size.width}`).toBeGreaterThanOrEqual(a.x);
        expect(s.x + e.data.frameWidth / 2, `${key} right @${size.width}`).toBeLessThanOrEqual(a.x + a.width);
        expect(s.y - e.data.frameHeight, `${key} top @${size.width}`).toBeGreaterThanOrEqual(a.y);
        expect(s.y, `${key} bottom @${size.width}`).toBeLessThanOrEqual(a.y + a.height);
      }
    }
  });

  it('under reduced motion every animation sprite is created on frame 0 and never plays', async () => {
    setMotion(true);
    const { scene, sprites } = await makeScene({});
    scene.create();
    for (const key of SHEETS) {
      const s = sprites.find((x: any) => x.key === key);
      expect(s, `${key} sprite`).toBeTruthy();
      expect(s.frameArg, `${key} frame`).toBe(0);
      expect(s.played, `${key} played`).toEqual([]);
    }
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

describe('GardenScene well and wheelbarrow taps', () => {
  it.each([
    ['well', 232, 104],
    ['wheelbarrow', 57, 130],
  ])('the boy stops on a free cell beside the %s', async (_n, x, y) => {
    const { scene, tap, boy } = await makeScene({});
    scene.create();
    tap(x, y);
    for (let i = 0; i < 600; i++) scene.update(0, 50);
    const { buildGrid, CELL_SIZE } = await import('../room/walkController');
    const { isFree } = await import('../room/pathfinding');
    const { gardenRoom } = await import('../room/rooms/gardenRoom');
    const b = boy();
    expect(isFree(buildGrid(gardenRoom), { x: Math.floor(b.x / CELL_SIZE), y: Math.floor(b.y / CELL_SIZE) })).toBe(true);
    expect(Math.hypot(b.x - x, b.y - y)).toBeLessThanOrEqual(40);
  });
});

describe('GardenScene animation anchors on the new art', () => {
  const find = async (key: string) => {
    const { GARDEN_EFFECTS } = await import('./gardenAnimations');
    return GARDEN_EFFECTS.find((x) => x.key === key)!;
  };

  it('washing hangs on the washing line left of the cottage', async () => {
    const e = await find('garden-washing');
    expect(e.x).toBeGreaterThanOrEqual(75);
    expect(e.x).toBeLessThanOrEqual(110);
    expect(e.y).toBeGreaterThanOrEqual(100);
    expect(e.y).toBeLessThanOrEqual(122);
  });

  it('glow sits on the Game Shell beside the path', async () => {
    const e = await find('garden-shell-glow');
    expect(e.x).toBeGreaterThanOrEqual(178);
    expect(e.x).toBeLessThanOrEqual(200);
    expect(e.y).toBeGreaterThanOrEqual(120);
    expect(e.y).toBeLessThanOrEqual(145);
  });

  it('hens stand clear of the well and the wheelbarrow', async () => {
    const e = await find('garden-hens');
    const w = e.data.frameWidth / 2;
    const feet = [e.x - w / 2, e.y - 4, e.x + w / 2, e.y];
    for (const r of [[215, 66, 250, 110], [40, 116, 76, 142]])
      expect(feet[0] < r[2] && feet[2] > r[0] && feet[1] < r[3] && feet[3] > r[1]).toBe(false);
  });

  it('every animation holds frame 0 under reduced motion', async () => {
    setMotion(true);
    const { scene, sprites } = await makeScene({});
    scene.create();
    for (const key of SHEETS) {
      const s = sprites.find((x: any) => x.key === key);
      expect(s.frameArg, key).toBe(0);
      expect(s.played, key).toEqual([]);
    }
  });
});
