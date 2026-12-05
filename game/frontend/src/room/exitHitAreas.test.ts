import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isDoorTap } from './doorHitArea';
import { gardenRoom } from './rooms/gardenRoom';
import { winterRoom } from './rooms/winterRoom';
import type { Point } from './types';

/**
 * Exit tap zones on the outdoor screens (winter garden, home garden, village).
 * The cottage door is entered by a tap on its drawn shape or on the small step in front of it;
 * the gate by a tap on its drawn shape. Any other tap only walks the boy to the tapped spot.
 *
 * Drawn shapes, read off the 320x180 art (winter-scene.webp, garden-scene.webp):
 * - the cottage door spans about x 150-172 and y 70-100 (the wall base is y=100); its step is
 *   the few pixels of ground right in front of it, y 100-106;
 * - the winter and garden gates sit at the bottom centre, about x 144-176 and y 160-180;
 * - the village gate is at x=282, y=130, drawn about x 264-300 and y 110-150.
 */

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

interface ScreenSpec {
  name: string;
  load: () => Promise<any>;
  className: string;
  hooksKey: string;
  /** Hook fired when the boy stands at the cottage door; absent for screens without a door. */
  doorHook?: string;
  /** Hook fired when the boy stands at the gate. */
  gateHook: string;
  /** Tap points on the drawn door and its step (only for screens with a door). */
  doorTaps?: Array<[string, Point]>;
  /** Tap points on the drawn gate. */
  gateTaps: Array<[string, Point]>;
  /** Tap points on the ground around the exits that are outside both drawn shapes. */
  nearMisses: Array<[string, Point]>;
}

const screens: ScreenSpec[] = [
  {
    name: 'winter garden',
    load: () => import('../scenes/WinterScene'),
    className: 'WinterScene',
    hooksKey: 'WINTER_HOOKS_KEY',
    doorHook: 'onDoorTap',
    gateHook: 'onGateTap',
    doorTaps: [
      ['drawn door centre', { x: 160, y: 85 }],
      ['drawn door top left', { x: 152, y: 72 }],
      ['drawn door bottom right', { x: 168, y: 98 }],
      ['door step', { x: 160, y: 102 }],
    ],
    gateTaps: [
      ['gate centre', { x: 160, y: 170 }],
      ['gate left part', { x: 150, y: 170 }],
      ['gate right part', { x: 170, y: 170 }],
      ['gate top', { x: 160, y: 162 }],
    ],
    nearMisses: [
      ['path in front of the cottage', { x: 160, y: 118 }],
      ['path left of the door line', { x: 150, y: 125 }],
      ['path between the door and the gate', { x: 160, y: 135 }],
      ['path just above the gate', { x: 160, y: 152 }],
    ],
  },
  {
    name: 'home garden',
    load: () => import('../scenes/GardenScene'),
    className: 'GardenScene',
    hooksKey: 'GARDEN_HOOKS_KEY',
    doorHook: 'onDoorTap',
    gateHook: 'onGateTap',
    doorTaps: [
      ['drawn door centre', { x: 161, y: 85 }],
      ['drawn door top left', { x: 152, y: 72 }],
      ['drawn door bottom right', { x: 170, y: 98 }],
      ['door step', { x: 161, y: 102 }],
    ],
    gateTaps: [
      ['gate centre', { x: 160, y: 170 }],
      ['gate left part', { x: 150, y: 170 }],
      ['gate right part', { x: 170, y: 170 }],
      ['gate top', { x: 160, y: 162 }],
    ],
    nearMisses: [
      ['path in front of the cottage', { x: 161, y: 118 }],
      ['path left of the door line', { x: 150, y: 125 }],
      ['path between the door and the gate', { x: 160, y: 135 }],
      ['path just above the gate', { x: 160, y: 152 }],
    ],
  },
  {
    name: 'village',
    load: () => import('../scenes/VillageScene'),
    className: 'VillageScene',
    hooksKey: 'VILLAGE_HOOKS_KEY',
    gateHook: 'onReturn',
    gateTaps: [
      ['gate centre', { x: 282, y: 130 }],
      ['gate upper left', { x: 268, y: 114 }],
      ['gate lower right', { x: 296, y: 146 }],
    ],
    nearMisses: [
      ['ground just above the gate', { x: 282, y: 105 }],
      ['ground just below the gate', { x: 282, y: 155 }],
      ['ground left of the gate', { x: 255, y: 130 }],
    ],
  },
];

async function makeScene(spec: ScreenSpec, hooks: Record<string, (...a: any[]) => void>) {
  vi.resetModules();
  const mod: any = await spec.load();
  const scene: any = new mod[spec.className]();
  const created = new Set<string>();
  const sprites: any[] = [];
  const handlers: Record<string, (...a: any[]) => void> = {};
  const registry = new Map<string, unknown>([[mod[spec.hooksKey], hooks]]);
  Object.assign(scene, {
    load: { image: () => {}, spritesheet: () => {} },
    add: {
      image: () => chain(),
      sprite: (x: number, y: number, key: string, frame?: number) => {
        const s = chain({
          x,
          y,
          key,
          frameArg: frame,
          play: (k: string) => {
            if (!created.has(k)) throw new Error(`Missing animation: ${k}`);
          },
        });
        sprites.push(s);
        return s;
      },
    },
    anims: {
      create: (c: any) => void created.add(c.key),
      exists: (k: string) => created.has(k),
      generateFrameNumbers: (_k: string, r: any) => ({ range: r }),
    },
    cameras: { main: chain({ getWorldPoint: (x: number, y: number) => ({ x, y }) }) },
    scale: { on: () => {}, off: () => {}, gameSize: { width: 640, height: 360 }, updateBounds: () => {} },
    events: { on: () => {}, once: () => {}, off: () => {} },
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
  const boy = () => sprites.find((s) => /boy/.test(String(s.key)));
  /** Runs the update loop until the boy has finished any walk. */
  const settle = (frames = 600) => {
    for (let i = 0; i < frames; i++) scene.update(0, 50);
  };
  return { scene, tap, boy, settle };
}

/** Taps one point on a fresh screen, lets the boy finish walking, and reports what fired. */
async function tapOnce(spec: ScreenSpec, point: Point) {
  const fired: Record<string, number> = { door: 0, gate: 0 };
  const hooks: Record<string, () => void> = {
    [spec.gateHook]: () => void (fired.gate += 1),
  };
  if (spec.doorHook) hooks[spec.doorHook] = () => void (fired.door += 1);
  const { scene, tap, boy, settle } = await makeScene(spec, hooks);
  scene.create();
  tap(point.x, point.y);
  settle();
  const b = boy();
  return { fired, boy: { x: b.x, y: b.y } };
}

beforeEach(() => {
  const mql = { matches: false, addEventListener: () => {}, removeEventListener: () => {} };
  const storage = makeStorage();
  vi.stubGlobal('window', { matchMedia: vi.fn(() => mql), localStorage: storage });
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('matchMedia', vi.fn(() => mql));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('cottage door hit area (pure)', () => {
  const doorOf = (room: { objects: { id: string; position: Point }[] }) =>
    room.objects.find((o) => o.id === 'door' || o.id === 'cottage-door')!.position;

  it.each([
    ['winter garden', winterRoom, [[160, 85], [152, 72], [168, 98], [160, 102]]],
    ['home garden', gardenRoom, [[161, 85], [152, 72], [170, 98], [161, 102]]],
  ] as const)('counts the drawn door and its step on the %s as door taps', (_name, room, points) => {
    const door = doorOf(room);
    for (const [x, y] of points) expect(isDoorTap({ x, y }, door), `${x},${y}`).toBe(true);
  });

  it.each([
    ['winter garden', winterRoom, [[160, 118], [160, 130], [160, 150]]],
    ['home garden', gardenRoom, [[161, 118], [161, 130], [161, 150]]],
  ] as const)('does not count the path in front of the cottage on the %s as a door tap', (_name, room, points) => {
    const door = doorOf(room);
    for (const [x, y] of points) expect(isDoorTap({ x, y }, door), `${x},${y}`).toBe(false);
  });
});

describe.each(screens)('$name exits', (spec) => {
  if (spec.doorTaps) {
    const doorTaps = spec.doorTaps;
    describe('cottage door', () => {
      it.each(doorTaps)('fires the door hook once for a tap on the %s', async (_label, point) => {
        const { fired } = await tapOnce(spec, point);
        expect(fired.door).toBe(1);
        expect(fired.gate).toBe(0);
      });
    });
  }

  describe('gate', () => {
    it.each(spec.gateTaps)('fires the gate hook once for a tap on the %s', async (_label, point) => {
      const { fired } = await tapOnce(spec, point);
      expect(fired.gate).toBe(1);
      expect(fired.door).toBe(0);
    });
  });

  describe('near misses', () => {
    it.each(spec.nearMisses)('walks the boy to the %s without firing an exit', async (_label, point) => {
      const { fired, boy } = await tapOnce(spec, point);
      expect(fired).toEqual({ door: 0, gate: 0 });
      expect(Math.abs(boy.x - point.x)).toBeLessThanOrEqual(8);
      expect(Math.abs(boy.y - point.y)).toBeLessThanOrEqual(8);
    });
  });
});
