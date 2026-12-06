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
      main: chain({ getWorldPoint: (sx: number, sy: number) => ({ x: sx / 2, y: sy / 2 }) }),
    },
    scale: { on: () => {}, off: () => {}, gameSize: { width: 640, height: 360 }, updateBounds: () => {} },
    events: { on: () => {}, once: () => {}, off: () => {} },
    input: {
      on: (ev: string, fn: any) => void (handlers[ev] = fn),
      off: (ev: string, fn: any) => void (handlers[ev] === fn && delete handlers[ev]),
      keyboard: { on: () => {}, off: () => {} },
    },
    game: {
      registry: { get: (k: string) => registry.get(k), set: (k: string, v: unknown) => void registry.set(k, v) },
      canvas: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 360 }) },
    },
  });
  return { scene, handlers };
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

/**
 * The dialogue box and action menu as the player sees them, wired the way main.ts wires
 * the room hooks: an arrival opens the object's menu and replaces the line; leaving closes the menu.
 */
async function rig() {
  const { arrivalLine } = await import('../room/interactions');
  const { boysRoom } = await import('../room/rooms/boysRoom');
  const { createDefaultState } = await import('../room/gameState');
  const view = { line: '', menu: null as string | null, arrivals: [] as string[] };
  const made = await makeScene({
    onObjectReady: (id: string) => {
      view.arrivals.push(id);
      view.menu = id;
      view.line = arrivalLine(boysRoom, createDefaultState(), id);
    },
    onDoorReady: () => {
      view.menu = 'door';
    },
    onLeaveObject: () => {
      view.menu = null;
    },
  });
  made.scene.create();
  let now = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const press = (kind: Kind, x: number, y: number) => {
    now += 500;
    made.handlers.pointerdown(pointer(kind, x, y));
  };
  const run = (frames: number) => {
    for (let i = 0; i < frames; i++) made.scene.update(0, 50);
  };
  const settle = () => run(800);
  return { ...made, boysRoom, view, press, run, settle };
}

/** The cell the boy stands on after a tap on `id` from a fresh game: the arrival spot a save should hold. */
async function arrivalAt(id: string): Promise<{ x: number; y: number }> {
  localStorage.clear();
  const r = await rig();
  const o = r.boysRoom.objects.find((x: { id: string }) => x.id === id)!;
  r.press('touch', o.position.x, o.position.y);
  r.settle();
  expect(r.view.arrivals).toEqual([id]);
  return { x: r.scene.walker.position.x, y: r.scene.walker.position.y };
}

/** Writes a valid save with the boy at `position`, then starts the real RoomScene on it. */
async function savedRig(position: { x: number; y: number }) {
  const { STORAGE_KEY } = await import('../room/gameState');
  localStorage.setItem(STORAGE_KEY, JSON.stringify(validSave(position)));
  const r = await rig();
  expect(r.scene.walker.position).toEqual(position);
  return r;
}

async function expectBoyBesideObject(scene: any, boysRoom: any, id: string) {
  const { buildGrid, CELL_SIZE } = await import('../room/walkController');
  const { isFree } = await import('../room/pathfinding');
  const o = boysRoom.objects.find((x: { id: string }) => x.id === id)!;
  const p = scene.walker.position;
  const cell = { x: Math.floor(p.x / CELL_SIZE), y: Math.floor(p.y / CELL_SIZE) };
  expect(isFree(buildGrid(boysRoom), cell)).toBe(true);
  expect(scene.walker.state).toBe('idle');
  expect(Math.hypot(p.x - o.position.x, p.y - o.position.y)).toBeLessThanOrEqual(CELL_SIZE * 3);
}

describe('the boy at the table arrival cell taps the bed', () => {
  it('the boy stops beside the bed, and the bed line and its menu replace the table line', async () => {
    const arrival = await arrivalAt('table');
    const { boysRoom, press, settle, scene, view } = await savedRig(arrival);
    const table = boysRoom.objects.find((x: { id: string }) => x.id === 'table')!;
    const bed = boysRoom.objects.find((x: { id: string }) => x.id === 'bed')!;
    const tableLine = table.inspect;
    expect(view.line).toBe('');

    press('touch', bed.position.x, bed.position.y);
    settle();

    expect(view.arrivals).toEqual(['bed']);
    await expectBoyBesideObject(scene, boysRoom, 'bed');
    expect(view.menu).toBe('bed');
    expect(view.line).toBe(bed.inspect);
    expect(view.line).not.toBe(tableLine);
    expect(view.line).not.toContain(tableLine);
  });

  it('the bed line and menu stay after many more frames, and no table text returns', async () => {
    const arrival = await arrivalAt('table');
    const { boysRoom, press, settle, run, view } = await savedRig(arrival);
    const table = boysRoom.objects.find((x: { id: string }) => x.id === 'table')!;
    const bed = boysRoom.objects.find((x: { id: string }) => x.id === 'bed')!;
    press('touch', bed.position.x, bed.position.y);
    settle();
    run(400);
    expect(view.arrivals).toEqual(['bed']);
    expect(view.menu).toBe('bed');
    expect(view.line).toBe(bed.inspect);
    expect(view.line).not.toContain(table.inspect);
  });
});

describe('a pot tap then a bed tap: an older walk-end or timer never replaces the bed', () => {
  it('the pot never shows a line or menu once the bed tap has been made', async () => {
    const { boysRoom, press, run, settle, view } = await rig();
    const pot = boysRoom.objects.find((x: { id: string }) => x.id === 'pot')!;
    const bed = boysRoom.objects.find((x: { id: string }) => x.id === 'bed')!;
    press('touch', pot.position.x, pot.position.y);
    run(3);
    press('touch', bed.position.x, bed.position.y);
    settle();
    run(400);
    expect(view.arrivals).toEqual(['bed']);
    expect(view.menu).toBe('bed');
    expect(view.line).toBe(bed.inspect);
    expect(view.line).not.toBe(pot.inspect);
  });

  it('a pot tap made before the bed tap, with the pot already reached, leaves the bed line and menu', async () => {
    const { boysRoom, press, run, settle, view } = await rig();
    const pot = boysRoom.objects.find((x: { id: string }) => x.id === 'pot')!;
    const bed = boysRoom.objects.find((x: { id: string }) => x.id === 'bed')!;
    press('touch', pot.position.x, pot.position.y);
    settle();
    expect(view.arrivals).toEqual(['pot']);
    press('touch', bed.position.x, bed.position.y);
    settle();
    run(400);
    expect(view.arrivals).toEqual(['pot', 'bed']);
    expect(view.menu).toBe('bed');
    expect(view.line).toBe(bed.inspect);
  });

  it('the boy then taps the bed again from its side: the bed line and menu are the last ones shown', async () => {
    const { boysRoom, press, run, settle, view } = await rig();
    const pot = boysRoom.objects.find((x: { id: string }) => x.id === 'pot')!;
    const bed = boysRoom.objects.find((x: { id: string }) => x.id === 'bed')!;
    press('touch', pot.position.x, pot.position.y);
    run(3);
    press('touch', bed.position.x, bed.position.y);
    settle();
    press('touch', bed.position.x, bed.position.y);
    settle();
    run(400);
    expect(view.arrivals.at(-1)).toBe('bed');
    expect(view.menu).toBe('bed');
    expect(view.line).toBe(bed.inspect);
  });
});
