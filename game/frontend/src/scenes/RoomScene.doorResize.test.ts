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

/** The game size the page starts with. */
const START_SIZE = { width: 640, height: 360 };

/** Viewports a player may have: phone portrait and landscape, a desktop window, and a very small window. */
const VIEWPORTS = [
  { name: 'phone portrait 390x844', width: 390, height: 844 },
  { name: 'phone landscape 844x390', width: 844, height: 390 },
  { name: 'desktop 1280x720', width: 1280, height: 720 },
  { name: 'small window 200x300', width: 200, height: 300 },
];

/**
 * Starts the real RoomScene on a fresh game. The viewport can then change: `resizeTo` is what Phaser's
 * RESIZE mode does on a window resize or a rotation (the game size becomes the viewport size, and the
 * RESIZE event fires). `press` taps a room point where the player sees it on the canvas as it is now.
 */
async function rig(hooks: Record<string, (...a: any[]) => void>) {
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
  // The canvas box (its CSS size on the page) and the camera zoom, as Phaser keeps them.
  const box = { width: START_SIZE.width, height: START_SIZE.height };
  const camera = { zoom: 0 };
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
      gameSize: { ...START_SIZE },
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
  // Phaser's zoom at start-up: the same fit create() asks for.
  camera.zoom = mod.getRoomZoom(START_SIZE.width, START_SIZE.height);
  scene.create();

  let now = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);

  /** The viewport changes (rotation or window resize): the canvas and the game size follow, then RESIZE fires. */
  const resizeTo = (width: number, height: number) => {
    box.width = width;
    box.height = height;
    scene.scale.gameSize = { width, height };
    scaleHandlers.resize?.();
  };

  /** A tap at room point (roomX, roomY), placed on screen through the canvas as it is right now. */
  const press = (kind: 'mouse' | 'touch', roomX: number, roomY: number) => {
    now += 500;
    const r = scene.game.canvas.getBoundingClientRect();
    const css = Math.min(r.width / scene.scale.gameSize.width, r.height / scene.scale.gameSize.height);
    // The room is drawn at the camera zoom times the canvas's CSS scale, centred in the canvas.
    const drawn = camera.zoom * css;
    const left = r.left + (r.width - mod.ROOM_WIDTH * drawn) / 2;
    const top = r.top + (r.height - mod.ROOM_HEIGHT * drawn) / 2;
    const clientX = left + roomX * drawn;
    const clientY = top + roomY * drawn;
    const event =
      kind === 'touch'
        ? { type: 'touchstart', pointerType: kind, clientX, clientY, changedTouches: [{ clientX, clientY }] }
        : { type: 'mousedown', pointerType: kind, clientX, clientY };
    handlers.pointerdown({ worldX: roomX, worldY: roomY, x: clientX, y: clientY, wasTouch: kind === 'touch', event });
  };

  const settle = () => {
    for (let i = 0; i < 800; i++) scene.update(0, 50);
  };

  const door = boysRoom.objects.find((o: { id: string }) => o.id === 'door')!.position;
  return { scene, boysRoom, press, settle, resizeTo, door };
}

/** A floor point just beside the door: inside the door's tap radius, not on any other object. */
const FLOOR_NEAR_DOOR = { x: 146, y: 176 };

beforeEach(() => {
  const mql = { matches: false, addEventListener: () => {}, removeEventListener: () => {} };
  const storage = makeStorage();
  vi.stubGlobal('window', { matchMedia: vi.fn(() => mql), localStorage: storage });
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('matchMedia', vi.fn(() => mql));
  localStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('door tap after the viewport changes size', () => {
  for (const vp of VIEWPORTS) {
    for (const kind of ['mouse', 'touch'] as const) {
      it(`a ${kind} tap on the door shows the LOOK OUTSIDE / GO OUTSIDE choice the first time, after resizing to ${vp.name}`, async () => {
        const doorReady: number[] = [];
        const made = await rig({ onDoorReady: (tapId: number) => void doorReady.push(tapId), onObjectReady: () => {}, onLeaveObject: () => {} });
        made.resizeTo(vp.width, vp.height);
        made.press(kind, made.door.x, made.door.y);
        made.settle();
        expect(doorReady.length).toBe(1);
      });
    }
  }

  it('after portrait, landscape and back again, each door tap shows the choice once', async () => {
    const doorReady: number[] = [];
    const objects: string[] = [];
    const made = await rig({ onDoorReady: (tapId: number) => void doorReady.push(tapId), onObjectReady: (id: string) => void objects.push(id), onLeaveObject: () => {} });
    const table = made.boysRoom.objects.find((o: { id: string }) => o.id === 'table')!.position;
    const turns = [
      { width: 390, height: 844 }, // portrait
      { width: 844, height: 390 }, // rotated to landscape
      { width: 390, height: 844 }, // rotated back
    ];
    let expected = 0;
    for (const turn of turns) {
      made.resizeTo(turn.width, turn.height);
      // Walk the boy away from the door first, so each door tap is a real walk to the door.
      made.press('touch', table.x, table.y);
      made.settle();
      expect(objects.at(-1)).toBe('table');
      made.press('touch', made.door.x, made.door.y);
      made.settle();
      expected += 1;
      expect(doorReady.length, `after the door tap at ${turn.width}x${turn.height}`).toBe(expected);
    }
  });
});

describe('floor tap near the door after the viewport changes size', () => {
  for (const vp of VIEWPORTS) {
    for (const kind of ['mouse', 'touch'] as const) {
      it(`a ${kind} tap on the floor by the door walks the boy to the door and shows the choice on arrival, after resizing to ${vp.name}`, async () => {
        const doorReady: { x: number; y: number }[] = [];
        const made = await rig({ onDoorReady: () => void doorReady.push({ x: made.scene.boy.x, y: made.scene.boy.y }), onObjectReady: () => {}, onLeaveObject: () => {} });
        made.resizeTo(vp.width, vp.height);
        made.press(kind, FLOOR_NEAR_DOOR.x, FLOOR_NEAR_DOOR.y);
        made.settle();
        const { doorWalkTarget } = await import('../room/rooms/boysRoom');
        const target = doorWalkTarget(made.boysRoom);
        expect({ x: made.scene.boy.x, y: made.scene.boy.y }).toEqual(target);
        expect(doorReady).toEqual([target]);
      });
    }
  }
});
