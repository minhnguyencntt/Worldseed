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

/** Scene rig that, like Phaser, throws when an animation or texture is used that was never created. */
async function makeScene(hooks: Record<string, (...a: any[]) => void>) {
  vi.resetModules();
  const mod = await import('./RoomScene');
  const { boysRoom } = await import('../room/rooms/boysRoom');
  const scene: any = new mod.RoomScene();
  const created = new Set<string>();
  const handlers: Record<string, (...a: any[]) => void> = {};
  const keyHandlers: Record<string, (e: any) => void> = {};
  const once: Record<string, () => void> = {};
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
      main: chain({ getWorldPoint: (sx: number, sy: number) => ({ x: sx / 2, y: sy / 2 }) }),
    },
    scale: { on: () => {}, off: () => {}, gameSize: { width: 640, height: 360 }, updateBounds: () => {} },
    events: { on: () => {}, once: (ev: string, fn: any) => void (once[ev] = fn), off: () => {} },
    input: {
      on: (ev: string, fn: any) => void (handlers[ev] = fn),
      off: (ev: string, fn: any) => void (handlers[ev] === fn && delete handlers[ev]),
      keyboard: { on: (ev: string, fn: any) => void (keyHandlers[ev] = fn), off: () => {} },
    },
    game: {
      registry: { get: (k: string) => registry.get(k), set: (k: string, v: unknown) => void registry.set(k, v) },
      canvas: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 360 }) },
    },
  });
  const tap = (roomX: number, roomY: number) =>
    handlers.pointerdown({ worldX: roomX, worldY: roomY });
  return { scene, boysRoom, tap, once, handlers };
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

type Kind = 'mouse' | 'touch';
const pointer = (kind: Kind, x: number, y: number) => ({
  worldX: x,
  worldY: y,
  x: x * 2,
  y: y * 2,
  wasTouch: kind === 'touch',
  event: { pointerType: kind },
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

/** Starts the real RoomScene; the clock moves 500 ms per press, so each tap is a new event. */
async function rig() {
  const objects: string[] = [];
  const made = await makeScene({
    onObjectReady: (id: string) => void objects.push(id),
    onDoorReady: () => {},
    onLeaveObject: () => {},
  });
  made.scene.create();
  let now = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const settle = () => {
    for (let i = 0; i < 800; i++) made.scene.update(0, 50);
  };
  const press = (kind: Kind, x: number, y: number) => {
    now += 500;
    made.handlers.pointerdown(pointer(kind, x, y));
  };
  return { ...made, objects, press, settle };
}

/** The cell the boy stands on after a tap on `id` from a fresh game: the arrival spot a save should hold. */
async function arrivalAt(id: string): Promise<{ x: number; y: number }> {
  localStorage.clear();
  const { boysRoom, press, settle, scene, objects } = await rig();
  const o = boysRoom.objects.find((x) => x.id === id)!;
  press('touch', o.position.x, o.position.y);
  settle();
  expect(objects).toEqual([id]);
  return { x: scene.walker.position.x, y: scene.walker.position.y };
}

/** Writes a valid save with the boy at `position`, then starts the real RoomScene on it. */
async function savedRig(position: { x: number; y: number }) {
  const { STORAGE_KEY } = await import('../room/gameState');
  localStorage.setItem(STORAGE_KEY, JSON.stringify(validSave(position)));
  const made = await rig();
  // The save is accepted: the boy starts on the saved cell, not at the spawn.
  expect(made.scene.walker.position).toEqual(position);
  return made;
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

describe('a valid save at the table arrival cell, then a bed tap', () => {
  it('the bed tap walks the boy beside the bed and only the bed line shows', async () => {
    const arrival = await arrivalAt('table');
    const { boysRoom, press, settle, scene, objects } = await savedRig(arrival);
    const bed = boysRoom.objects.find((x: { id: string }) => x.id === 'bed')!;
    press('touch', bed.position.x, bed.position.y);
    settle();
    expect(objects).toEqual(['bed']);
    await expectBoyBesideObject(scene, boysRoom, 'bed');
  });

  it('a table tap then a bed tap from the table arrival cell: the bed is the last line and the boy ends beside it', async () => {
    const arrival = await arrivalAt('table');
    const { boysRoom, press, settle, scene, objects } = await savedRig(arrival);
    const table = boysRoom.objects.find((x: { id: string }) => x.id === 'table')!;
    const bed = boysRoom.objects.find((x: { id: string }) => x.id === 'bed')!;
    press('touch', table.position.x, table.position.y);
    press('touch', bed.position.x, bed.position.y);
    settle();
    expect(objects.at(-1)).toBe('bed');
    await expectBoyBesideObject(scene, boysRoom, 'bed');
  });
});

describe('a pot tap then a bed tap', () => {
  it('when all timers run, only the bed line and its menu show', async () => {
    const { boysRoom, press, settle, objects } = await rig();
    const pot = boysRoom.objects.find((x: { id: string }) => x.id === 'pot')!;
    const bed = boysRoom.objects.find((x: { id: string }) => x.id === 'bed')!;
    press('touch', pot.position.x, pot.position.y);
    press('touch', bed.position.x, bed.position.y);
    settle();
    expect(objects).toEqual(['bed']);
  });
});
