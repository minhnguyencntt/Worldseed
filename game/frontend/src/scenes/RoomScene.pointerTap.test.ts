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

/** Screen pixels per room pixel: the room is shown at this integer zoom, as on a real canvas. */
const SCREEN_SCALE = 2;

/**
 * Starts the real RoomScene. The canvas is shown 1:1 at the page origin, so a screen (client)
 * coordinate maps to the same room point the player sees under the finger.
 */
async function makeScene(hooks: Record<string, (...a: any[]) => void>) {
  vi.resetModules();
  const mod = await import('./RoomScene');
  const { boysRoom } = await import('../room/rooms/boysRoom');
  const scene: any = new mod.RoomScene();
  const created = new Set<string>();
  const handlers: Record<string, (...a: any[]) => void> = {};
  const sprite = (x: number, y: number, key: string) =>
    chain({
      x,
      y,
      key,
      play: (k: string) => {
        if (!created.has(k)) throw new Error(`Missing animation: ${k}`);
      },
    });
  const registry = new Map<string, unknown>([[mod.ROOM_HOOKS_KEY, hooks]]);
  Object.assign(scene, {
    load: { image: () => {}, spritesheet: () => {} },
    add: { image: () => chain(), sprite },
    anims: {
      create: (c: { key: string }) => void created.add(c.key),
      exists: (k: string) => created.has(k),
      generateFrameNumbers: () => [],
    },
    cameras: {
      main: {
        zoom: SCREEN_SCALE,
        setZoom: () => {},
        centerOn: () => {},
        getWorldPoint: (sx: number, sy: number) => ({ x: sx, y: sy }),
      },
    },
    scale: {
      on: () => {},
      off: () => {},
      gameSize: { width: 320 * SCREEN_SCALE, height: 180 * SCREEN_SCALE },
      updateBounds: () => {},
    },
    events: { on: () => {}, once: () => {}, off: () => {} },
    input: {
      on: (ev: string, fn: any) => void (handlers[ev] = fn),
      off: (ev: string, fn: any) => void (handlers[ev] === fn && delete handlers[ev]),
      keyboard: { on: () => {}, off: () => {} },
    },
    game: {
      registry: { get: (k: string) => registry.get(k), set: (k: string, v: unknown) => void registry.set(k, v) },
      canvas: {
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 320 * SCREEN_SCALE, height: 180 * SCREEN_SCALE }),
      },
    },
  });
  return { scene, boysRoom, handlers };
}

beforeEach(() => {
  const mql = { matches: false, addEventListener: () => {}, removeEventListener: () => {} };
  const storage = makeStorage();
  vi.stubGlobal('window', { matchMedia: vi.fn(() => mql), localStorage: storage });
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('matchMedia', vi.fn(() => mql));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** A save loadState accepts: version 2 and started, with the boy at `position`. */
function validSave(position: { x: number; y: number }) {
  return {
    version: 2,
    started: true,
    world: 'boys-room',
    screen: 'room',
    position,
    facing: 'down',
    doorUnlocked: false,
    dialogueLine: '',
    looted: [],
    lookedUnder: [],
    opened: [],
    inventory: [],
    purse: 0,
    journal: [],
    patch: 'empty',
    pot: 'empty',
    backpackOpened: false,
    watered: false,
    askedAboutRoad: false,
    weatherTurn: 0,
    mapMarkFollowed: false,
    questsPaid: [],
  };
}

/**
 * A pointer as the browser reports it: screen coordinates in clientX/clientY on the event,
 * with Phaser's own room-space worldX/worldY alongside them.
 */
function screenTap(kind: 'mouse' | 'touch', roomX: number, roomY: number) {
  const clientX = roomX * SCREEN_SCALE;
  const clientY = roomY * SCREEN_SCALE;
  // A touch arrives as a TouchEvent: its screen point is in changedTouches; a mouse event carries it directly.
  const event =
    kind === 'touch'
      ? { type: 'touchstart', pointerType: kind, clientX, clientY, changedTouches: [{ clientX, clientY }] }
      : { type: 'mousedown', pointerType: kind, clientX, clientY };
  return {
    worldX: roomX,
    worldY: roomY,
    x: clientX,
    y: clientY,
    wasTouch: kind === 'touch',
    event,
  };
}

/** Starts the scene on a fresh game with the clock moving 500 ms per press, so each tap is a new event. */
async function rig(save?: { x: number; y: number }) {
  localStorage.clear();
  if (save) {
    const { STORAGE_KEY } = await import('../room/gameState');
    localStorage.setItem(STORAGE_KEY, JSON.stringify(validSave(save)));
  }
  const objects: string[] = [];
  const made = await makeScene({
    onObjectReady: (id: string) => void objects.push(id),
    onDoorReady: () => {},
    onLeaveObject: () => {},
  });
  made.scene.create();
  let now = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const press = (kind: 'mouse' | 'touch', x: number, y: number) => {
    now += 500;
    made.handlers.pointerdown(screenTap(kind, x, y));
  };
  const settle = () => {
    for (let i = 0; i < 800; i++) made.scene.update(0, 50);
  };
  return { ...made, objects, press, settle };
}

/** The point the boy stands on after a tap on `id` from a fresh game: the arrival spot a save holds. */
async function arrivalAt(id: string): Promise<{ x: number; y: number }> {
  const { boysRoom, press, settle, scene, objects } = await rig();
  const o = boysRoom.objects.find((x: { id: string }) => x.id === id)!;
  press('touch', o.position.x, o.position.y);
  settle();
  expect(objects).toEqual([id]);
  return { x: scene.walker.position.x, y: scene.walker.position.y };
}

async function expectBoyBesideObject(scene: any, boysRoom: any, id: string) {
  const { buildGrid, CELL_SIZE } = await import('../room/walkController');
  const { isFree } = await import('../room/pathfinding');
  const o = boysRoom.objects.find((x: { id: string }) => x.id === id)!;
  const p = scene.walker.position;
  const cell = { x: Math.floor(p.x / CELL_SIZE), y: Math.floor(p.y / CELL_SIZE) };
  expect(isFree(buildGrid(boysRoom), cell)).toBe(true);
  expect(scene.walker.state).toBe('idle');
  expect(scene.boy.x).toBe(p.x);
  expect(scene.boy.y).toBe(p.y);
  expect(Math.hypot(p.x - o.position.x, p.y - o.position.y)).toBeLessThanOrEqual(CELL_SIZE * 3);
}

describe('a bed tap through the pointer handler, from an object arrival cell in a valid started save', () => {
  for (const from of ['table', 'pot']) {
    for (const kind of ['mouse', 'touch'] as const) {
      it(`a ${kind} bed tap from the ${from} arrival cell walks beside the bed and the bed arrives once`, async () => {
        const { boysRoom } = await import('../room/rooms/boysRoom');
        const arrival = await arrivalAt(from);
        const { press, settle, scene, objects } = await rig(arrival);
        // The save is accepted: the boy starts on the arrival cell.
        expect(scene.walker.position).toEqual(arrival);
        const bed = boysRoom.objects.find((x: { id: string }) => x.id === 'bed')!;
        press(kind, bed.position.x, bed.position.y);
        settle();
        expect(objects).toEqual(['bed']);
        await expectBoyBesideObject(scene, boysRoom, 'bed');
      });
    }
  }
});
