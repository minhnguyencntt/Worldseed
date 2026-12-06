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

/** The game's own size (its config): a 320x180 room shown at zoom 2. It does not change with the page. */
const GAME_SIZE = { width: 640, height: 360 };
/** The canvas as the page first lays it out: its CSS box is the game size. */
const FULL_CANVAS = { width: 640, height: 360 };
/**
 * The canvas box once the dialogue box and the action bar show: the page gives the canvas less height.
 * The layout shifts without a window resize, so Phaser sees no RESIZE: the game size and zoom stay.
 */
const RESIZED_CANVAS = { width: 640, height: 300 };

/** Starts the real RoomScene on a canvas of `canvas` CSS size, with the page-level rectangle at the origin. */
async function makeScene(hooks: Record<string, (...a: any[]) => void>, canvas: { width: number; height: number }) {
  vi.resetModules();
  const mod = await import('./RoomScene');
  const { boysRoom } = await import('../room/rooms/boysRoom');
  const scene: any = new mod.RoomScene();
  const created = new Set<string>();
  const handlers: Record<string, (...a: any[]) => void> = {};
  const scaleHandlers: Record<string, (...a: any[]) => void> = {};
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
  // The canvas box (its CSS size on the page) moves; the game size stays as configured.
  const box = { ...canvas };
  const camera = { zoom: 0, x: 0, y: 0 };
  const fitZoom = (w: number, h: number) => mod.getRoomZoom(w, h);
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
        get zoom() {
          return camera.zoom;
        },
        setZoom: (z: number) => void (camera.zoom = z),
        centerOn: () => {},
        getWorldPoint: (sx: number, sy: number) => ({ x: sx, y: sy }),
      },
    },
    scale: {
      on: (ev: string, fn: any) => void (scaleHandlers[ev] = fn),
      off: (ev: string, fn: any) => void (scaleHandlers[ev] === fn && delete scaleHandlers[ev]),
      gameSize: { ...GAME_SIZE },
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
        getBoundingClientRect: () => ({ left: 0, top: 0, width: box.width, height: box.height }),
      },
    },
  });
  // The page layout shifts: the canvas box changes size, and no RESIZE event reaches the scene.
  const shiftLayout = (size: { width: number; height: number }) => {
    box.width = size.width;
    box.height = size.height;
  };
  // Phaser's zoom at start-up: the same whole-number fit as create() asks for.
  camera.zoom = fitZoom(GAME_SIZE.width, GAME_SIZE.height);
  return { scene, boysRoom, handlers, shiftLayout };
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
 * Starts the scene on a fresh game (or on `save`) with the clock moving 500 ms per press.
 * `canvas` is the canvas size the scene starts on.
 */
async function rig(canvas: { width: number; height: number }, save?: { x: number; y: number }) {
  localStorage.clear();
  if (save) {
    const { STORAGE_KEY } = await import('../room/gameState');
    localStorage.setItem(STORAGE_KEY, JSON.stringify(validSave(save)));
  }
  const objects: string[] = [];
  const made = await makeScene(
    {
      onObjectReady: (id: string) => void objects.push(id),
      onDoorReady: () => {},
      onLeaveObject: () => {},
    },
    canvas,
  );
  made.scene.create();
  let now = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  /** A tap at room point (roomX, roomY), placed on screen through the canvas as it is right now. */
  const press = (kind: 'mouse' | 'touch', roomX: number, roomY: number) => {
    now += 500;
    // The game canvas is drawn contained and centred in its box: this is the point the player sees.
    const box = made.scene.game.canvas.getBoundingClientRect();
    const css = Math.min(box.width / GAME_SIZE.width, box.height / GAME_SIZE.height);
    const left = box.left + (box.width - GAME_SIZE.width * css) / 2;
    const top = box.top + (box.height - GAME_SIZE.height * css) / 2;
    // The room is shown at the camera's zoom (2) times the canvas's CSS scale.
    const clientX = left + roomX * 2 * css;
    const clientY = top + roomY * 2 * css;
    // A touch arrives as a TouchEvent: its screen point is in changedTouches; a mouse event carries it directly.
    const event =
      kind === 'touch'
        ? { type: 'touchstart', pointerType: kind, clientX, clientY, changedTouches: [{ clientX, clientY }] }
        : { type: 'mousedown', pointerType: kind, clientX, clientY };
    made.handlers.pointerdown({ worldX: roomX, worldY: roomY, x: clientX, y: clientY, wasTouch: kind === 'touch', event });
  };
  const settle = () => {
    for (let i = 0; i < 800; i++) made.scene.update(0, 50);
  };
  return { ...made, objects, press, settle };
}

/** The point the boy stands on after a tap on `id` from a fresh game: the arrival spot a save holds. */
async function arrivalAt(id: string): Promise<{ x: number; y: number }> {
  const { boysRoom, press, settle, scene, objects } = await rig(FULL_CANVAS);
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

describe('a bed tap on the real room layout, after the canvas is resized for the dialogue box and action bar', () => {
  for (const from of ['table', 'pot']) {
    for (const kind of ['mouse', 'touch'] as const) {
      it(`a ${kind} bed tap from the ${from} arrival cell walks beside the bed and the bed arrives once`, async () => {
        const arrival = await arrivalAt(from);
        const { boysRoom } = await import('../room/rooms/boysRoom');
        const { press, settle, scene, objects, shiftLayout } = await rig(FULL_CANVAS, arrival);
        // The save is accepted: the boy starts on the arrival cell.
        expect(scene.walker.position).toEqual(arrival);
        // The dialogue box and action bar show: the canvas shrinks before the player taps.
        shiftLayout(RESIZED_CANVAS);
        const bed = boysRoom.objects.find((x: { id: string }) => x.id === 'bed')!;
        press(kind, bed.position.x, bed.position.y);
        settle();
        expect(objects).toEqual(['bed']);
        await expectBoyBesideObject(scene, boysRoom, 'bed');
      });
    }
  }
});
