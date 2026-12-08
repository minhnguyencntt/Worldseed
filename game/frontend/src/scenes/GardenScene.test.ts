import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { backpackMarkerShown, createStateStore, STORAGE_KEY, type GameState, type StateStore } from '../room/gameState';
import { createItem, POT_PLACE, SEED_BAG_ITEM, SOIL_PATCH_PLACE, useItem } from '../room/items';
import { harvest, plantSoilPatch, water } from '../room/interactions';
import { gardenRoom } from '../room/rooms/gardenRoom';
import { doorHitArea } from '../room/doorHitArea';
import { henHitArea } from '../room/henHitAreas';
import { GARDEN_EFFECTS, PATCH_MARKER_KEY, PATCH_MARKER_STILL_FRAME, SOIL_PATCH_KEY, SPROUT_KEY } from './gardenAnimations';
import { GARDEN_HEIGHT, GARDEN_WIDTH, PATCH_MARKER_AREA, getGardenZoom } from './GardenScene';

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

// ---- Garden patch marker: the arrow over the empty soil patch, and planting from it ----
// Contract these tests rely on (on top of the existing GardenScene and gardenAnimations exports):
//  - gardenAnimations exports PATCH_MARKER_KEY, PATCH_MARKER_STILL_FRAME and createPatchMarkerSprite(scene, x, y, reduceMotion).
//    The scene shows the arrow with it exactly while a seed is held and the soil patch is empty.
//  - GardenScene exports PATCH_MARKER_AREA: the arrow's tap zone in garden pixels (44 CSS px at the smallest zoom).
//  - The arrow, the patch and USE (plantAtPatch) all walk the boy to the patch; he plants the seed on arrival.
//  - The arrow sits above the patch, inside the garden, with a depth above the boy's.

type Pt = { x: number; y: number };
type Box = { x: number; y: number; width: number; height: number };

const MARKER = JSON.parse(readFileSync(resolve(__dirname, '../../public/assets/garden/patch-marker.json'), 'utf8')) as {
  frameWidth: number;
  frameHeight: number;
  frameCount: number;
  fps: number;
};
const PATCH_POS: Pt = gardenRoom.objects.find((o) => o.id === 'soil-patch')!.position;
const STEP_MS = 50;
/** How close the boy stands to the patch once he has planted (the nearest free cell beside it). */
const PATCH_REACH = 20;

type Timer = { at: number; run: () => void; dead: boolean };

class PatchClock {
  now = 0;
  readonly anims = new Map<string, { frames: number; fps: number; repeat: number }>();
  private timers: Timer[] = [];

  after(ms: number, run: () => void): Timer {
    const t: Timer = { at: this.now + ms, run, dead: false };
    this.timers.push(t);
    return t;
  }

  advance(ms: number): void {
    this.now += ms;
    const due = this.timers.filter((t) => !t.dead && t.at <= this.now);
    this.timers = this.timers.filter((t) => !t.dead && t.at > this.now);
    for (const t of due) if (!t.dead) t.run();
  }
}

class PatchSprite {
  depth = 0;
  visible = true;
  frame: number;
  origin = { x: 0.5, y: 0.5 };
  destroyed = false;
  played: string[] = [];
  playing?: string;
  readonly anims = { stop: () => this.stop() };
  private hooks: { ev: string; fn: (...args: any[]) => void; once: boolean }[] = [];
  private completion?: Timer;

  constructor(
    private readonly clock: PatchClock,
    public x: number,
    public y: number,
    public key: string,
    frame: number,
  ) {
    this.frame = frame;
  }

  setOrigin(x = 0.5, y = x) {
    this.origin = { x, y };
    return this;
  }
  setDepth(depth: number) {
    this.depth = depth;
    return this;
  }
  setVisible(visible: boolean) {
    this.visible = visible;
    return this;
  }
  setScale() {
    return this;
  }
  setAlpha() {
    return this;
  }
  setFrame(frame: number) {
    this.frame = frame;
    return this;
  }
  setTexture(key: string, frame = 0) {
    this.key = key;
    this.frame = frame;
    return this;
  }
  play(key: string) {
    const a = this.clock.anims.get(key);
    if (!a) throw new Error(`Missing animation: ${key}`);
    this.stop();
    this.played.push(key);
    this.playing = key;
    if (a.repeat < 0) return this;
    this.completion = this.clock.after((a.frames / a.fps) * 1000, () => {
      this.playing = undefined;
      this.emit('animationcomplete', key);
    });
    return this;
  }
  stop() {
    if (this.completion) this.completion.dead = true;
    this.completion = undefined;
    this.playing = undefined;
    return this;
  }
  on(ev: string, fn: (...args: any[]) => void) {
    this.hooks.push({ ev, fn, once: false });
    return this;
  }
  once(ev: string, fn: (...args: any[]) => void) {
    this.hooks.push({ ev, fn, once: true });
    return this;
  }
  off(ev: string, fn: (...args: any[]) => void) {
    this.hooks = this.hooks.filter((h) => !(h.ev === ev && h.fn === fn));
    return this;
  }
  private emit(ev: string, ...args: unknown[]) {
    for (const h of [...this.hooks]) {
      if (h.ev !== ev) continue;
      if (h.once) this.hooks = this.hooks.filter((x) => x !== h);
      h.fn(...args);
    }
  }
  destroy() {
    this.stop();
    this.hooks = [];
    this.destroyed = true;
  }
}

/** The arrow's (or any sprite's) drawn box, from its origin and the json frame size. */
function boxOf(s: PatchSprite): Box {
  return {
    x: s.x - s.origin.x * MARKER.frameWidth,
    y: s.y - s.origin.y * MARKER.frameHeight,
    width: MARKER.frameWidth,
    height: MARKER.frameHeight,
  };
}

const inRect = (p: Pt, r: Box) => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
const seedCount = (store: StateStore) => store.state.inventory.filter((i) => i.id === 'seed').length;

/** A store with a fresh game: the boy holds the seed the Backpack gives, then `setup` changes it. */
function storeWith(setup?: (s: GameState) => void, storage = makeStorage()): { store: StateStore; storage: ReturnType<typeof makeStorage> } {
  const store = createStateStore(storage);
  store.update((s) => void s.inventory.push(createItem('seed')));
  if (setup) store.update(setup);
  return { store, storage };
}

async function mountPatchScene(store: StateStore, reduce = false, extraHooks: Record<string, (...a: any[]) => unknown> = {}) {
  setMotion(reduce);
  vi.resetModules();
  const mod = await import('./GardenScene');
  const scene: any = new mod.GardenScene();
  const clock = new PatchClock();
  const sprites: PatchSprite[] = [];
  const sheets: { key: string; url: string; config: any }[] = [];
  const shutdownFns: (() => void)[] = [];
  const inputs = new Map<string, (p: { worldX: number; worldY: number }) => void>();
  const lines: string[] = [];
  let plantCalls = 0;
  const hooks = {
    onSay: (line: string) => void lines.push(line),
    onPlant: () => {
      plantCalls++;
      let used = false;
      store.update((s) => {
        used = useItem(s, 'seed', SOIL_PATCH_PLACE).used;
      });
      return used;
    },
    ...extraHooks,
  };
  const registry = new Map<string, unknown>([
    [mod.GARDEN_HOOKS_KEY, hooks],
    [mod.GARDEN_STATE_KEY, store.state],
  ]);
  const make = (x: number, y: number, key: string, frame = 0) => {
    const s = new PatchSprite(clock, x, y, key, frame);
    sprites.push(s);
    return s;
  };
  Object.assign(scene, {
    load: {
      image: () => {},
      spritesheet: (key: string, url: string, config: any) => void sheets.push({ key, url, config }),
    },
    add: {
      image: (x: number, y: number, key: string) => make(x, y, key),
      sprite: (x: number, y: number, key: string, frame?: number) => make(x, y, key, frame ?? 0),
    },
    time: { delayedCall: (ms: number, cb: () => void) => clock.after(ms, cb) },
    tweens: { add: () => ({}), killTweensOf: () => {} },
    anims: {
      create: (c: any) =>
        clock.anims.set(c.key, {
          frames: c.frames.end - c.frames.start + 1,
          fps: c.frameRate,
          repeat: c.repeat ?? 0,
        }),
      exists: (k: string) => clock.anims.has(k),
      generateFrameNumbers: (_k: string, r: { start: number; end: number }) => ({ start: r.start, end: r.end }),
    },
    cameras: {
      main: {
        setZoom() {
          return this;
        },
        centerOn() {
          return this;
        },
      },
    },
    scale: { on: () => {}, off: () => {}, gameSize: { width: 640, height: 360 }, updateBounds: () => {} },
    events: {
      on: () => {},
      off: () => {},
      once: (ev: string, fn: () => void) => {
        if (ev === 'shutdown') shutdownFns.push(fn);
      },
    },
    input: {
      on: (ev: string, fn: (p: { worldX: number; worldY: number }) => void) => void inputs.set(ev, fn),
      off: (ev: string, fn: unknown) => {
        if (inputs.get(ev) === fn) inputs.delete(ev);
      },
      keyboard: { on: () => {}, off: () => {} },
    },
    game: {
      registry: { get: (k: string) => registry.get(k), set: (k: string, v: unknown) => void registry.set(k, v) },
      canvas: {},
    },
  });
  scene.preload();
  scene.create();

  const run = (ticks = 1) => {
    for (let i = 0; i < ticks; i++) {
      clock.advance(STEP_MS);
      scene.update(clock.now, STEP_MS);
    }
  };
  const runUntil = (cond: () => boolean, limit = 600) => {
    for (let i = 0; i < limit && !cond(); i++) run(1);
  };
  const allArrows = () => sprites.filter((s) => s.key === PATCH_MARKER_KEY);
  const arrow = () => allArrows().at(-1);
  return {
    scene,
    sprites,
    sheets,
    lines,
    run,
    runUntil,
    settle: () => run(600),
    plants: () => plantCalls,
    tap: (x: number, y: number) => inputs.get('pointerdown')?.({ worldX: x, worldY: y }),
    plantAtPatch: () => scene.plantAtPatch(),
    shutdown: () => {
      for (const fn of shutdownFns) fn();
    },
    allArrows,
    arrow,
    arrowShown: () => {
      const a = arrow();
      return !!a && !a.destroyed && a.visible;
    },
    boy: () => sprites.find((s) => s.key.startsWith('boy') && !s.destroyed)!,
    sprout: () => sprites.find((s) => s.key === SPROUT_KEY)!,
    patch: () => sprites.find((s) => s.key === SOIL_PATCH_KEY)!,
    plantPlays: () => sprites.flatMap((s) => s.played).filter((k) => k.includes('plant')).length,
  };
}

describe('garden patch marker: shown while the seed is held and the patch is empty', () => {
  it('shows the arrow above the soil patch when the scene opens with the seed held', async () => {
    const m = await mountPatchScene(storeWith().store);
    expect(m.arrowShown()).toBe(true);
    const b = boxOf(m.arrow()!);
    expect(Math.abs(b.x + b.width / 2 - PATCH_POS.x), 'centred on the patch').toBeLessThanOrEqual(2);
    expect(b.y + b.height, 'bottom edge above the patch').toBeLessThanOrEqual(PATCH_POS.y);
  });

  it('keeps the arrow inside the garden', async () => {
    const m = await mountPatchScene(storeWith().store);
    const b = boxOf(m.arrow()!);
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.y).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(GARDEN_WIDTH);
    expect(b.y + b.height).toBeLessThanOrEqual(GARDEN_HEIGHT);
  });

  it('draws the arrow in front of the boy', async () => {
    const m = await mountPatchScene(storeWith().store);
    expect(m.arrow()!.depth).toBeGreaterThan(m.boy().depth);
  });

  it('animates the arrow with its own loop while motion is allowed', async () => {
    const m = await mountPatchScene(storeWith().store);
    expect(m.arrow()!.played.some((k) => k.includes('patch-marker'))).toBe(true);
  });

  it('hides the arrow when no seed is held', async () => {
    const m = await mountPatchScene(storeWith((s) => void (s.inventory = [])).store);
    expect(m.arrowShown()).toBe(false);
  });

  it('hides the arrow once the patch holds a planted seed, and shows the sprout', async () => {
    const m = await mountPatchScene(storeWith((s) => void (s.patch = 'planted')).store);
    expect(m.arrowShown()).toBe(false);
    expect(m.sprout().visible).toBe(true);
  });

  it('does not depend on whether the Backpack was opened', async () => {
    const m = await mountPatchScene(storeWith((s) => void (s.backpackOpened = true)).store);
    expect(m.arrowShown()).toBe(true);
  });
});

describe('garden patch marker: touch target and tap owner', () => {
  it('the arrow tap zone is at least 44 CSS px across at the smallest real garden zoom', () => {
    const zoom = getGardenZoom(260, 146);
    expect(PATCH_MARKER_AREA.width * zoom).toBeGreaterThanOrEqual(44);
    expect(PATCH_MARKER_AREA.height * zoom).toBeGreaterThanOrEqual(44);
  });

  it('the arrow tap zone holds the middle of the arrow', async () => {
    const m = await mountPatchScene(storeWith().store);
    const b = boxOf(m.arrow()!);
    expect(inRect({ x: b.x + b.width / 2, y: b.y + b.height / 2 }, PATCH_MARKER_AREA)).toBe(true);
  });

  it('the arrow tap zone overlaps neither the gate, the cottage door nor the hens', () => {
    const gate = { x: 144, y: 160, width: 32, height: 20 };
    const door = gardenRoom.objects.find((o) => o.id === 'cottage-door')!;
    const hen = GARDEN_EFFECTS.find((e) => e.key === 'garden-hens')!;
    const henRect = henHitArea({ x: hen.x, y: hen.y }, { width: hen.data.frameWidth, height: hen.data.frameHeight });
    expect(overlaps(PATCH_MARKER_AREA, gate), 'gate').toBe(false);
    expect(overlaps(PATCH_MARKER_AREA, doorHitArea(door.position)), 'door').toBe(false);
    expect(overlaps(PATCH_MARKER_AREA, henRect), 'hens').toBe(false);
  });

  it('tapping the arrow walks the boy to the patch and plants once, not a plain walk to the tap', async () => {
    const { store } = storeWith();
    const m = await mountPatchScene(store);
    const b = boxOf(m.arrow()!);
    m.tap(b.x + b.width / 2, b.y + b.height / 2);
    m.settle();
    expect(m.plants()).toBe(1);
    expect(seedCount(store)).toBe(0);
    expect(Math.hypot(m.boy().x - PATCH_POS.x, m.boy().y - PATCH_POS.y)).toBeLessThanOrEqual(PATCH_REACH);
  });
});

describe('garden patch marker: planting from the patch, the arrow or USE', () => {
  it('tapping the patch walks the boy there and uses the seed only on arrival', async () => {
    const { store } = storeWith();
    const m = await mountPatchScene(store);
    m.tap(PATCH_POS.x, PATCH_POS.y);
    m.run(3);
    expect(m.plants(), 'still walking').toBe(0);
    expect(seedCount(store), 'seed kept on the way').toBe(1);
    m.settle();
    expect(m.plants()).toBe(1);
    expect(seedCount(store)).toBe(0);
    expect(Math.hypot(m.boy().x - PATCH_POS.x, m.boy().y - PATCH_POS.y)).toBeLessThanOrEqual(PATCH_REACH);
  });

  it('USE on the seed walks the boy to the patch and plants it the same way', async () => {
    const { store } = storeWith();
    const m = await mountPatchScene(store);
    m.plantAtPatch();
    m.settle();
    expect(m.plants()).toBe(1);
    expect(seedCount(store)).toBe(0);
    expect(Math.hypot(m.boy().x - PATCH_POS.x, m.boy().y - PATCH_POS.y)).toBeLessThanOrEqual(PATCH_REACH);
  });

  it('repeated taps and USE during the walk and the effect use exactly one seed', async () => {
    const { store } = storeWith((s) => void s.inventory.push(createItem('seed')));
    const m = await mountPatchScene(store);
    expect(seedCount(store)).toBe(2);
    const b = boxOf(m.arrow()!);
    m.tap(PATCH_POS.x, PATCH_POS.y);
    m.run(2);
    m.tap(b.x + b.width / 2, b.y + b.height / 2);
    m.plantAtPatch();
    m.run(2);
    m.tap(PATCH_POS.x, PATCH_POS.y);
    m.plantAtPatch();
    m.runUntil(() => m.plants() === 1);
    m.tap(PATCH_POS.x, PATCH_POS.y);
    m.plantAtPatch();
    m.settle();
    expect(m.plants()).toBe(1);
    expect(seedCount(store)).toBe(1);
  });

  it('on arrival the planting effect plays once, the sprout shows and the arrow and Backpack marker go', async () => {
    const { store } = storeWith();
    const m = await mountPatchScene(store);
    m.tap(PATCH_POS.x, PATCH_POS.y);
    m.settle();
    expect(m.plantPlays()).toBe(1);
    expect(m.sprout().visible).toBe(true);
    expect(m.arrowShown()).toBe(false);
    expect(store.state.patch).toBe('planted');
    expect(backpackMarkerShown(store.state)).toBe(false);
  });

  it('a walk redirected before arrival keeps the seed, plants nothing and leaves the arrow up', async () => {
    const { store } = storeWith();
    const m = await mountPatchScene(store);
    m.tap(PATCH_POS.x, PATCH_POS.y);
    m.run(3);
    m.tap(165, 125);
    m.settle();
    expect(m.plants()).toBe(0);
    expect(seedCount(store)).toBe(1);
    expect(m.arrowShown()).toBe(true);
    expect(m.sprout().visible).toBe(false);
    expect(Math.hypot(m.boy().x - 165, m.boy().y - 125)).toBeLessThan(8);
  });

  it('leaving the garden before arrival plants nothing and keeps the seed', async () => {
    const { store } = storeWith();
    const m = await mountPatchScene(store);
    m.tap(PATCH_POS.x, PATCH_POS.y);
    m.run(3);
    m.shutdown();
    m.settle();
    m.tap(PATCH_POS.x, PATCH_POS.y);
    m.settle();
    expect(m.plants()).toBe(0);
    expect(seedCount(store)).toBe(1);
    expect(store.state.patch).toBe('empty');
  });

  it('with no seed held, USE and a tap on the patch plant nothing and do not walk the boy', async () => {
    const { store } = storeWith((s) => void (s.inventory = []));
    const m = await mountPatchScene(store);
    const start = { x: m.boy().x, y: m.boy().y };
    m.plantAtPatch();
    m.tap(PATCH_POS.x, PATCH_POS.y);
    m.settle();
    expect(m.plants()).toBe(0);
    expect({ x: m.boy().x, y: m.boy().y }).toEqual(start);
  });
});

describe('garden patch marker: survives a reload', () => {
  it('after planting, a reload shows the sprout with no arrow, no seed and no Backpack marker', async () => {
    const { store, storage } = storeWith();
    const first = await mountPatchScene(store);
    first.tap(PATCH_POS.x, PATCH_POS.y);
    first.settle();
    const reloaded = createStateStore(storage);
    const second = await mountPatchScene(reloaded);
    expect(second.sprout().visible).toBe(true);
    expect(second.arrowShown()).toBe(false);
    expect(seedCount(reloaded)).toBe(0);
    expect(backpackMarkerShown(reloaded.state)).toBe(false);
    expect(second.plantPlays(), 'no planting animation on reload').toBe(0);
  });

  it('a reload with the seed held and the patch still empty shows the arrow again', async () => {
    const { storage } = storeWith();
    const m = await mountPatchScene(createStateStore(storage));
    expect(m.arrowShown()).toBe(true);
  });
});

describe('garden patch marker: reduced motion', () => {
  it('shows the arrow as a still frame under reduced motion', async () => {
    const m = await mountPatchScene(storeWith().store, true);
    expect(m.arrowShown()).toBe(true);
    expect(m.arrow()!.played).toEqual([]);
    expect(m.arrow()!.frame).toBe(PATCH_MARKER_STILL_FRAME);
  });

  it('plants with the same state changes and no planting animation under reduced motion', async () => {
    const { store } = storeWith();
    const m = await mountPatchScene(store, true);
    m.tap(PATCH_POS.x, PATCH_POS.y);
    m.settle();
    expect(m.plants()).toBe(1);
    expect(seedCount(store)).toBe(0);
    expect(m.plantPlays()).toBe(0);
    expect(m.sprout().visible).toBe(true);
    expect(m.arrowShown()).toBe(false);
    expect(backpackMarkerShown(store.state)).toBe(false);
  });
});

describe('garden patch marker: cleanup on shutdown', () => {
  it('destroys the arrow, stops its animation and drops the pointer listener', async () => {
    const m = await mountPatchScene(storeWith().store);
    const arrow = m.arrow()!;
    m.shutdown();
    expect(arrow.destroyed).toBe(true);
    expect(arrow.playing).toBeUndefined();
    expect(() => m.tap(PATCH_POS.x, PATCH_POS.y)).not.toThrow();
  });
});

// ---- Seed planted in the flower pot: the garden stays quiet about the seed ----
// Contract these tests rely on: planting in the pot is useItem(state, 'seed', POT_PLACE), which uses up the
// seed and marks state.pot 'planted'. The garden reads that saved place for its arrow, hints and planting.

/** Any garden line that asks the player to plant, or that invites a seed into the empty patch. */
const PLANT_REQUEST = /plant|ready for a seed/i;
const plantInPot = (s: GameState) => void useItem(s, 'seed', POT_PLACE);

describe('garden: a seed planted in the flower pot is no longer asked for in the garden', () => {
  it('shows no arrow and no sprout once the seed is in the pot', async () => {
    const { store } = storeWith(plantInPot);
    expect(store.state.pot).toBe('planted');
    expect(seedCount(store)).toBe(0);
    const m = await mountPatchScene(store);
    expect(m.arrowShown()).toBe(false);
    expect(m.sprout().visible).toBe(false);
  });

  it('says no request to plant when the scene opens', async () => {
    const m = await mountPatchScene(storeWith(plantInPot).store);
    expect(m.lines.filter((l) => PLANT_REQUEST.test(l))).toEqual([]);
  });

  it('tapping the patch neither walks the boy to it nor asks for a seed', async () => {
    const { store } = storeWith(plantInPot);
    const m = await mountPatchScene(store);
    const start = { x: m.boy().x, y: m.boy().y };
    m.tap(PATCH_POS.x, PATCH_POS.y);
    m.settle();
    expect(m.plants()).toBe(0);
    expect({ x: m.boy().x, y: m.boy().y }).toEqual(start);
    expect(m.lines.filter((l) => PLANT_REQUEST.test(l))).toEqual([]);
  });

  it('USE on the seed does not walk the boy to the patch or plant anything', async () => {
    const { store } = storeWith(plantInPot);
    const m = await mountPatchScene(store);
    const start = { x: m.boy().x, y: m.boy().y };
    m.plantAtPatch();
    m.settle();
    expect(m.plants()).toBe(0);
    expect({ x: m.boy().x, y: m.boy().y }).toEqual(start);
    expect(store.state.patch).toBe('empty');
  });

  it('a second seed still held does not bring back the arrow, the hint or the planting', async () => {
    // Planting in one place rules out the other until START OVER, so the pot-planted garden stays quiet.
    const { store } = storeWith((s) => {
      plantInPot(s);
      s.inventory.push(createItem('seed'));
    });
    const m = await mountPatchScene(store);
    expect(m.arrowShown()).toBe(false);
    expect(m.lines.filter((l) => PLANT_REQUEST.test(l))).toEqual([]);
    m.tap(PATCH_POS.x, PATCH_POS.y);
    m.plantAtPatch();
    m.settle();
    expect(m.plants()).toBe(0);
    expect(seedCount(store)).toBe(1);
    expect(store.state.patch).toBe('empty');
  });

  it('a reload after the pot planting stays quiet: no arrow, no sprout and no request', async () => {
    const { storage } = storeWith(plantInPot);
    const reloaded = createStateStore(storage);
    expect(reloaded.state.pot).toBe('planted');
    const m = await mountPatchScene(reloaded);
    expect(m.arrowShown()).toBe(false);
    expect(m.sprout().visible).toBe(false);
    expect(m.lines.filter((l) => PLANT_REQUEST.test(l))).toEqual([]);
  });
});

describe('garden: the held seed, the arrow and the garden planting work as before', () => {
  it('with the seed held and the pot empty, arriving asks the player to plant it at the patch', async () => {
    const { store } = storeWith();
    expect(store.state.pot).toBe('empty');
    const m = await mountPatchScene(store);
    expect(m.lines.some((l) => /plant this seed at the soil patch/i.test(l))).toBe(true);
    expect(m.arrowShown()).toBe(true);
  });

  it('with the seed held and the pot empty, a tap on the patch still plants it in the garden', async () => {
    const { store } = storeWith();
    const m = await mountPatchScene(store);
    m.tap(PATCH_POS.x, PATCH_POS.y);
    m.settle();
    expect(m.plants()).toBe(1);
    expect(seedCount(store)).toBe(0);
    expect(store.state.patch).toBe('planted');
    expect(store.state.pot).toBe('empty');
  });

  it('an existing save with a garden sprout shows the sprout unchanged, with no arrow', async () => {
    // An old save has no pot field: it loads as an empty pot and keeps the garden sprout.
    const { storage } = storeWith((s) => {
      s.patch = 'planted';
      s.inventory = [];
    });
    const saved = JSON.parse(storage.getItem(STORAGE_KEY)!);
    delete saved.pot;
    storage.setItem(STORAGE_KEY, JSON.stringify(saved));
    const reloaded = createStateStore(storage);
    expect(reloaded.state.patch).toBe('planted');
    expect(reloaded.state.pot).toBe('empty');
    const m = await mountPatchScene(reloaded);
    expect(m.sprout().visible).toBe(true);
    expect(m.arrowShown()).toBe(false);
    expect(m.plantPlays(), 'no planting animation on load').toBe(0);
  });
});

describe('garden: tapping the planted and watered patch asks for a harvest', () => {
  const plantedWatered = (s: GameState) => {
    s.inventory = [];
    s.patch = 'planted';
    s.watered = true;
    s.harvested = false;
  };
  const plantedUnwatered = (s: GameState) => {
    s.inventory = [];
    s.patch = 'planted';
    s.watered = false;
    s.harvested = false;
  };
  /** A harvest hook that runs the real harvest rule: the carrot is added and the patch is emptied. */
  function harvestCounter(store: StateStore) {
    const calls = { count: 0 };
    const extra = {
      onHarvest: () => {
        calls.count++;
        harvest(store);
      },
    };
    return { calls, extra };
  }

  it('walks the boy to the patch and calls onHarvest once, only on arrival', async () => {
    const { store } = storeWith(plantedWatered);
    const { calls, extra } = harvestCounter(store);
    const m = await mountPatchScene(store, false, extra);
    m.tap(PATCH_POS.x, PATCH_POS.y);
    m.run(3);
    expect(calls.count, 'still walking').toBe(0);
    m.settle();
    expect(calls.count).toBe(1);
    expect(Math.hypot(m.boy().x - PATCH_POS.x, m.boy().y - PATCH_POS.y)).toBeLessThanOrEqual(PATCH_REACH);
  });

  it('repeated taps while walking and after the harvest call onHarvest only once', async () => {
    const { store } = storeWith(plantedWatered);
    const { calls, extra } = harvestCounter(store);
    const m = await mountPatchScene(store, false, extra);
    m.tap(PATCH_POS.x, PATCH_POS.y);
    m.run(2);
    m.tap(PATCH_POS.x, PATCH_POS.y);
    m.settle();
    m.tap(PATCH_POS.x, PATCH_POS.y);
    m.settle();
    expect(calls.count).toBe(1);
  });

  it('does not call onHarvest for an unwatered planted patch; the tap still waters the sprout', async () => {
    const { store } = storeWith(plantedUnwatered);
    const { calls, extra } = harvestCounter(store);
    let waterings = 0;
    const m = await mountPatchScene(store, false, {
      ...extra,
      onWater: () => {
        waterings++;
        store.update((s) => void (s.watered = true));
        return 'The sprout is watered.';
      },
    });
    m.tap(PATCH_POS.x, PATCH_POS.y);
    m.settle();
    expect(calls.count).toBe(0);
    expect(waterings).toBe(1);
    expect(store.state.patch).toBe('planted');
  });

  it('does not call onHarvest for a patch harvested earlier and emptied: a tap offers planting, not a harvest', async () => {
    const { store } = storeWith((s) => {
      s.inventory = [{ ...SEED_BAG_ITEM }];
      s.patch = 'empty';
      s.watered = true;
    });
    const { calls, extra } = harvestCounter(store);
    const m = await mountPatchScene(store, false, { ...extra, onPlant: () => plantSoilPatch(store) });
    m.tap(PATCH_POS.x, PATCH_POS.y);
    m.settle();
    expect(store.state.patch).toBe('planted');
    expect(calls.count).toBe(0);
  });

  it('does not call onHarvest for an empty patch tap', async () => {
    const { store } = storeWith((s) => void (s.inventory = []));
    const { calls, extra } = harvestCounter(store);
    const m = await mountPatchScene(store, false, extra);
    m.tap(PATCH_POS.x, PATCH_POS.y);
    m.settle();
    expect(calls.count).toBe(0);
  });
});

describe('garden: the emptied patch is planted, watered and harvested again by touch with the seed bag', () => {
  /** The save after one harvest: the seed bag held, the patch empty, the sprout watered once before. */
  const afterFirstHarvest = (s: GameState) => {
    s.inventory = [{ ...SEED_BAG_ITEM }];
    s.patch = 'empty';
    s.pot = 'empty';
    s.watered = true;
    s.harvested = true;
  };

  /** The garden hooks with the real rules: planting with the seed bag, watering and harvesting. */
  const realRules = (store: StateStore) => ({
    onPlant: () => plantSoilPatch(store),
    onWater: () => water(store).text,
    onHarvest: () => void harvest(store),
  });

  it('shows the planting arrow over the emptied patch while the boy holds the seed bag', async () => {
    const { store } = storeWith(afterFirstHarvest);
    const m = await mountPatchScene(store, false, realRules(store));
    expect(m.arrowShown()).toBe(true);
  });

  it('a tap on the emptied patch plants it again and the seed bag stays in the backpack', async () => {
    const { store } = storeWith(afterFirstHarvest);
    const m = await mountPatchScene(store, false, realRules(store));
    m.tap(PATCH_POS.x, PATCH_POS.y);
    m.settle();
    expect(store.state.patch).toBe('planted');
    expect(store.state.inventory.filter((i) => i.id === 'seed-bag')).toHaveLength(1);
    expect(m.arrowShown()).toBe(false);
  });

  it('plant, water and harvest by touch give one carrot and leave the patch empty', async () => {
    const { store } = storeWith(afterFirstHarvest);
    const m = await mountPatchScene(store, false, realRules(store));
    m.tap(PATCH_POS.x, PATCH_POS.y);
    m.settle();
    m.tap(PATCH_POS.x, PATCH_POS.y);
    m.settle();
    m.tap(PATCH_POS.x, PATCH_POS.y);
    m.settle();
    expect(store.state.inventory.filter((i) => i.id === 'carrot')).toHaveLength(1);
    expect(store.state.patch).toBe('empty');
    expect(m.arrowShown()).toBe(true);
  });

  it('three plant, water and harvest rounds by touch give three carrots', async () => {
    const { store } = storeWith(afterFirstHarvest);
    const m = await mountPatchScene(store, false, realRules(store));
    for (let round = 0; round < 3; round++) {
      for (let tap = 0; tap < 3; tap++) {
        m.tap(PATCH_POS.x, PATCH_POS.y);
        m.settle();
      }
    }
    expect(store.state.inventory.filter((i) => i.id === 'carrot')).toHaveLength(3);
    expect(store.state.inventory.filter((i) => i.id === 'seed-bag')).toHaveLength(1);
  });
});
