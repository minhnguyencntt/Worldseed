import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { boysRoom } from '../room/rooms/boysRoom';
import { createDefaultState, loadState, type GameState } from '../room/gameState';
import { createItem } from '../room/items';
import { buildGrid, CELL_SIZE } from '../room/walkController';
import { isFree } from '../room/pathfinding';

// Phaser needs a browser; replace it with a minimal Scene base class.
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

type Call = { method: string; args: unknown[] };

/** Chainable fake of a Phaser game object that records nothing but never throws. */
function fakeObject(extra: Record<string, unknown> = {}): any {
  const target: any = { destroyed: false, ...extra };
  return new Proxy(target, {
    get(t, prop: string) {
      if (prop in t) return t[prop];
      if (prop === 'destroy') {
        return () => {
          t.destroyed = true;
        };
      }
      if (prop === 'setVisible') {
        return (visible: boolean) => {
          t.visible = visible;
          return new Proxy(t, this as ProxyHandler<any>);
        };
      }
      return () => new Proxy(t, this as ProxyHandler<any>);
    },
    set(t, prop: string, value) {
      t[prop] = value;
      return true;
    },
  });
}

function makeContext(width = 640, height = 360) {
  const images: { x: number; y: number; key: string; obj: any }[] = [];
  const sprites: { key: string; obj: any; played: string[] }[] = [];
  const loadedImages: string[] = [];
  const loadedSheets: { key: string; config: any }[] = [];
  const anims: { key: string; config: any }[] = [];
  const handlers: { target: string; event: string; fn: unknown; on: boolean }[] = [];
  const pointerHandlers: ((pointer: unknown) => void)[] = [];
  const registry = new Map<string, unknown>();
  let graphicsCalls = 0;

  const emitter = (target: string) => ({
    on: (event: string, fn: unknown) => {
      handlers.push({ target, event, fn, on: true });
    },
    once: (event: string, fn: unknown) => {
      handlers.push({ target, event, fn, on: true });
    },
    off: (event: string, fn: unknown) => {
      handlers.push({ target, event, fn, on: false });
    },
  });

  const ctx = {
    load: {
      image: (key: string) => void loadedImages.push(key),
      spritesheet: (key: string, _url: string, config: any) => void loadedSheets.push({ key, config }),
    },
    add: {
      image: (x: number, y: number, key: string) => {
        const obj = fakeObject({ x, y, key });
        images.push({ x, y, key, obj });
        return obj;
      },
      sprite: (x: number, y: number, key: string) => {
        const entry = { key, obj: null as any, played: [] as string[] };
        entry.obj = fakeObject({
          x,
          y,
          key,
          anims: {
            play: (k: string) => void entry.played.push(k),
            stop: () => {},
          },
          play: (k: string) => void entry.played.push(k),
        });
        sprites.push(entry);
        return entry.obj;
      },
      graphics: () => {
        graphicsCalls++;
        return fakeObject();
      },
      rectangle: () => {
        graphicsCalls++;
        return fakeObject();
      },
    },
    anims: {
      create: (config: any) => {
        anims.push({ key: config.key, config });
        return config;
      },
      exists: (key: string) => anims.some((a) => a.key === key),
      generateFrameNumbers: (key: string, cfg: any) => [{ key, ...cfg }],
    },
    textures: { exists: () => true, get: () => ({ setFilter: () => {} }) },
    cameras: { main: fakeObject() },
    scale: Object.assign(emitter('scale'), { width, height, gameSize: { width, height }, updateBounds: () => {} }),
    events: emitter('events'),
    input: {
      on: (event: string, fn: (pointer: unknown) => void) => {
        if (event === 'pointerdown') pointerHandlers.push(fn);
      },
      off: () => {},
    },
    game: {
      registry: {
        get: (key: string) => registry.get(key),
        set: (key: string, value: unknown) => void registry.set(key, value),
      },
    },
    sys: { settings: { key: 'room' } },
  };
  return {
    ctx,
    images,
    sprites,
    loadedImages,
    loadedSheets,
    anims,
    handlers,
    pointerHandlers,
    registry,
    get graphicsCalls() {
      return graphicsCalls;
    },
  };
}

function stubMotion(reduce: boolean) {
  const mql = {
    matches: reduce,
    media: '(prefers-reduced-motion: reduce)',
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  };
  const matchMedia = vi.fn(() => mql);
  vi.stubGlobal('window', { matchMedia });
  vi.stubGlobal('matchMedia', matchMedia);
}

async function load() {
  vi.resetModules();
  return import('./RoomScene');
}

async function makeScene(width?: number, height?: number) {
  const mod = await load();
  const scene: any = new mod.RoomScene();
  const rig = makeContext(width, height);
  Object.assign(scene, rig.ctx);
  return { mod, scene, rig };
}

beforeEach(() => stubMotion(false));
afterEach(() => vi.unstubAllGlobals());

const FURNITURE = ['bed', 'wardrobe', 'shelves', 'table', 'door', 'map', 'backpack'];

describe('getRoomZoom', () => {
  it('uses the largest whole multiple of 320x180 that fits', async () => {
    const { getRoomZoom } = await load();
    expect(getRoomZoom(320, 180)).toBe(1);
    expect(getRoomZoom(640, 360)).toBe(2);
    expect(getRoomZoom(700, 400)).toBe(2);
    expect(getRoomZoom(1366, 400)).toBe(2);
    expect(getRoomZoom(1920, 1080)).toBe(6);
  });

  it('is limited by the smaller dimension', async () => {
    const { getRoomZoom } = await load();
    expect(getRoomZoom(2000, 180)).toBe(1);
    expect(getRoomZoom(320, 2000)).toBe(1);
  });

  it('shrinks below 1 only when the viewport is smaller than the room, never overflowing', async () => {
    const { getRoomZoom } = await load();
    const z = getRoomZoom(280, 300);
    expect(z).toBeGreaterThan(0);
    expect(z).toBeLessThan(1);
    expect(320 * z).toBeLessThanOrEqual(280);
    expect(180 * z).toBeLessThanOrEqual(300);
  });

  it('returns a safe value for a zero-sized viewport', async () => {
    const { getRoomZoom } = await load();
    expect(getRoomZoom(0, 0)).toBeGreaterThan(0);
  });
});

describe('RoomScene preload', () => {
  it('has the scene key exported and used', async () => {
    const { mod, scene } = await makeScene();
    expect(typeof mod.ROOM_SCENE_KEY).toBe('string');
    expect(scene.sys.settings.key).toBe(mod.ROOM_SCENE_KEY);
  });

  it('loads the room shell, every furniture image and the boy idle sheet from files', async () => {
    const { scene, rig } = await makeScene();
    scene.preload();
    expect(rig.loadedImages).toContain('room-shell');
    for (const key of FURNITURE) expect(rig.loadedImages).toContain(key);
    const sheet = rig.loadedSheets.find((s) => s.key === 'boy-idle');
    expect(sheet).toBeDefined();
    expect(sheet!.config.frameWidth).toBe(32);
    expect(sheet!.config.frameHeight).toBe(48);
  });
});

describe('RoomScene create', () => {
  it('draws the shell, all furniture and the boy from images, not Graphics', async () => {
    const { scene, rig } = await makeScene();
    scene.preload();
    scene.create();
    const keys = rig.images.map((i) => i.key);
    expect(keys).toContain('room-shell');
    for (const key of FURNITURE) expect(keys).toContain(key);
    expect(rig.sprites.some((s) => s.key === 'boy-idle')).toBe(true);
    expect(rig.graphicsCalls).toBe(0);
  });

  it('builds a looping idle animation from the frame data', async () => {
    const { scene, rig } = await makeScene();
    scene.preload();
    scene.create();
    const idle = rig.anims.find((a) => /idle/.test(a.key));
    expect(idle).toBeDefined();
    expect(idle!.config.frameRate).toBe(2); // fps in boy-idle.json
    expect(idle!.config.repeat).toBe(-1);
    expect(rig.sprites.find((s) => s.key === 'boy-idle')!.played.length).toBeGreaterThan(0);
  });

  it('keeps the room shell inside the room bounds at the origin of the world', async () => {
    const { scene, rig } = await makeScene();
    scene.preload();
    scene.create();
    const shell = rig.images.find((i) => i.key === 'room-shell')!;
    expect(shell.x).toBe(0);
    expect(shell.y).toBe(0);
  });

  it('places the boy inside the 320x180 room', async () => {
    const { scene, rig } = await makeScene();
    scene.preload();
    scene.create();
    const boy = rig.sprites.find((s) => s.key === 'boy-idle')!.obj;
    expect(boy.x).toBeGreaterThanOrEqual(0);
    expect(boy.x).toBeLessThanOrEqual(320);
    expect(boy.y).toBeGreaterThanOrEqual(0);
    expect(boy.y).toBeLessThanOrEqual(180);
  });

  it('rests the boy on a still frame when the player prefers reduced motion', async () => {
    stubMotion(true);
    const { scene, rig } = await makeScene();
    scene.preload();
    scene.create();
    const boy = rig.sprites.find((s) => s.key === 'boy-idle')!;
    expect(boy.played).toEqual([]);
  });
});

describe('RoomScene resize and shutdown', () => {
  it('listens to resize so the canvas follows the viewport', async () => {
    const { scene, rig } = await makeScene();
    scene.preload();
    scene.create();
    expect(rig.handlers.some((h) => h.target === 'scale' && h.event === 'resize' && h.on)).toBe(true);
  });

  it('removes its resize listener on shutdown', async () => {
    const { scene, rig } = await makeScene();
    scene.preload();
    scene.create();
    const shutdown = rig.handlers.find((h) => h.target === 'events' && h.event === 'shutdown' && h.on);
    expect(shutdown).toBeDefined();
    (shutdown!.fn as () => void)();
    const resizeOn = rig.handlers.find((h) => h.target === 'scale' && h.event === 'resize' && h.on)!;
    expect(
      rig.handlers.some((h) => h.target === 'scale' && h.event === 'resize' && !h.on && h.fn === resizeOn.fn),
    ).toBe(true);
  });

  it('destroys its objects on shutdown so a restart does not duplicate them', async () => {
    const { scene, rig } = await makeScene();
    scene.preload();
    scene.create();
    const shutdown = rig.handlers.find((h) => h.target === 'events' && h.event === 'shutdown' && h.on)!;
    (shutdown.fn as () => void)();
    for (const i of rig.images) expect(i.obj.destroyed).toBe(true);
    for (const s of rig.sprites) expect(s.obj.destroyed).toBe(true);
  });
});

describe('flower pot', () => {
  // The pot is the room object with this id. Its sprout sheet: 48x48 frames, 2 frames a second, as in pot-sprout.json.
  const SPROUT_FRAME = 48;
  const SPROUT_FPS = 2;
  // A phone 320 CSS px wide gives the room a 260 CSS px canvas (the garden's measured case): zoom 0.8125.
  const PHONE_CANVAS = { width: 260, height: 146 };
  const TOUCH_MIN_CSS = 44;
  // The window's touch area today: the taps within this many room pixels of its position.
  const WINDOW_TAP_RADIUS = 18;

  let storage: Map<string, string>;
  beforeEach(() => {
    storage = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => (storage.has(k) ? storage.get(k)! : null),
      setItem: (k: string, v: string) => void storage.set(k, String(v)),
      removeItem: (k: string) => void storage.delete(k),
      clear: () => storage.clear(),
    });
  });
  afterEach(() => vi.restoreAllMocks());

  const potObject = () => {
    const pot = boysRoom.objects.find((o) => o.id === 'pot');
    if (!pot) throw new Error('the room has no pot');
    return pot;
  };
  const windowObject = () => boysRoom.objects.find((o) => o.id === 'window')!;

  /** A room scene built the way the game builds it: the shared state and hooks come from the registry. */
  async function roomWith(state?: GameState, width?: number, height?: number) {
    const { mod, scene, rig } = await makeScene(width, height);
    if (state) rig.registry.set(mod.GAME_STATE_KEY, state);
    const ready: string[] = [];
    rig.registry.set(mod.ROOM_HOOKS_KEY, {
      onObjectReady: (id: string) => void ready.push(id),
      onDoorReady: () => {},
      onLeaveObject: () => {},
    });
    scene.preload();
    scene.create();
    return { mod, scene, rig, ready };
  }

  /** Taps as the player makes them: each tap is a separate pointer event, half a second apart. */
  function tapper(rig: { pointerHandlers: ((p: unknown) => void)[] }, scene: any) {
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => (now += 500));
    const tap = (x: number, y: number) => {
      for (const fn of rig.pointerHandlers) fn({ worldX: x, worldY: y, x, y });
    };
    /** The object a tap at this room point selects, if any. */
    const selected = (x: number, y: number): string | undefined => {
      tap(x, y);
      return scene.pendingObject as string | undefined;
    };
    const settle = () => {
      for (let i = 0; i < 800; i++) scene.update(0, 50);
    };
    return { tap, selected, settle };
  }

  /** Sprout sprites that are on screen (not hidden and not destroyed). */
  const shownSprouts = (rig: { sprites: { key: string; obj: any; played: string[] }[] }) =>
    rig.sprites.filter((s) => s.key === 'pot-sprout' && s.obj.visible !== false && !s.obj.destroyed);

  const plantedState = () => {
    const state = createDefaultState();
    state.pot = 'planted';
    state.inventory = [];
    return state;
  };

  it('loads the empty pot image and the sprout sheet from files', async () => {
    const { scene, rig } = await makeScene();
    scene.preload();
    expect(rig.loadedImages).toContain('flower-pot');
    const sheet = rig.loadedSheets.find((s) => s.key === 'pot-sprout');
    expect(sheet).toBeDefined();
    expect(sheet!.config.frameWidth).toBe(SPROUT_FRAME);
    expect(sheet!.config.frameHeight).toBe(SPROUT_FRAME);
  });

  it('draws the pot at its place in the room', async () => {
    const { rig } = await roomWith(createDefaultState());
    const pot = potObject();
    const image = rig.images.find((i) => i.key === 'flower-pot');
    expect(image, 'pot image drawn').toBeDefined();
    expect(image!.x).toBe(pot.position.x);
    expect(image!.y).toBe(pot.position.y);
  });

  it('shows the pot empty, with no sprout, when the seed is still in the backpack', async () => {
    const { rig } = await roomWith(createDefaultState());
    expect(shownSprouts(rig)).toHaveLength(0);
  });

  it('shows the pot empty when the seed was planted in the garden instead', async () => {
    const state = createDefaultState();
    state.patch = 'planted';
    state.inventory = [];
    const { rig } = await roomWith(state);
    expect(shownSprouts(rig)).toHaveLength(0);
    expect(rig.images.some((i) => i.key === 'flower-pot' && i.obj.visible !== false)).toBe(true);
  });

  it('shows a planted pot with an animated sprout, at the pot, on the room scene', async () => {
    const { rig } = await roomWith(plantedState());
    const shown = shownSprouts(rig);
    expect(shown).toHaveLength(1);
    const pot = potObject();
    expect(shown[0].obj.x).toBe(pot.position.x);
    expect(shown[0].obj.y).toBe(pot.position.y);
    expect(shown[0].played.some((k) => /pot-sprout/.test(k))).toBe(true);
    const anim = rig.anims.find((a) => /pot-sprout/.test(a.key));
    expect(anim, 'sprout animation created').toBeDefined();
    expect(anim!.config.frameRate).toBe(SPROUT_FPS);
    expect(anim!.config.repeat).toBe(-1);
  });

  it('under reduced motion the planted sprout is shown as a still frame', async () => {
    stubMotion(true);
    const { rig } = await roomWith(plantedState());
    const shown = shownSprouts(rig);
    expect(shown).toHaveLength(1);
    expect(shown[0].played).toEqual([]);
  });

  it('tapping the pot while holding the seed walks the boy to it and plants the seed', async () => {
    const state = createDefaultState();
    state.inventory.push(createItem('seed'));
    expect(state.inventory.map((i) => i.id)).toContain('seed');
    const { scene, rig } = await roomWith(state);
    const { tap, settle } = tapper(rig, scene);
    const pot = potObject();
    tap(pot.position.x, pot.position.y);
    settle();
    const at = scene.walker.position;
    expect(Math.hypot(at.x - pot.position.x, at.y - pot.position.y)).toBeLessThanOrEqual(CELL_SIZE * 3);
    expect(state.pot).toBe('planted');
    expect(state.inventory.map((i) => i.id)).not.toContain('seed');
    expect(state.journal.some((line) => /seed/i.test(line) && /pot/i.test(line))).toBe(true);
    expect(shownSprouts(rig)).toHaveLength(1);
  });

  it('tapping the pot without a seed plants nothing', async () => {
    const state = createDefaultState();
    state.inventory = [];
    const { scene, rig } = await roomWith(state);
    const { tap, settle } = tapper(rig, scene);
    const pot = potObject();
    tap(pot.position.x, pot.position.y);
    settle();
    expect(state.pot).toBe('empty');
    expect(shownSprouts(rig)).toHaveLength(0);
  });

  it('a pot planted by a tap still shows its sprout after a reload', async () => {
    const state = createDefaultState();
    state.inventory.push(createItem('seed'));
    const { scene, rig } = await roomWith(state);
    const { tap, settle } = tapper(rig, scene);
    const pot = potObject();
    tap(pot.position.x, pot.position.y);
    settle();
    expect(loadState().pot).toBe('planted');

    const reloaded = await roomWith(undefined);
    expect(shownSprouts(reloaded.rig)).toHaveLength(1);
  });

  /**
   * Top-left of the largest-needed square of room points that all select the pot, searched near the pot.
   * Each point is one tap; a square of n x n room pixels is n x n CSS px times the zoom.
   */
  function potSquare(selected: (x: number, y: number) => string | undefined, n: number) {
    const pot = potObject();
    const half = 34;
    const x0 = Math.max(0, pot.position.x - half);
    const y0 = Math.max(0, pot.position.y - half);
    const x1 = Math.min(boysRoom.width - 1, pot.position.x + half);
    const y1 = Math.min(boysRoom.height - 1, pot.position.y + half);
    const hit: boolean[][] = [];
    for (let y = y0; y <= y1; y++) {
      const row: boolean[] = [];
      for (let x = x0; x <= x1; x++) row.push(selected(x, y) === 'pot');
      hit.push(row);
    }
    for (let j = 0; j + n <= hit.length; j++) {
      for (let i = 0; i + n <= hit[0].length; i++) {
        let all = true;
        for (let dy = 0; dy < n && all; dy++) {
          for (let dx = 0; dx < n && all; dx++) all = hit[j + dy][i + dx];
        }
        if (all) return { x0: x0 + i, y0: y0 + j, n };
      }
    }
    return undefined;
  }

  it('the pot has a touch area at least 44 CSS px square at the smallest room zoom on a 320-wide phone', async () => {
    const { mod, scene, rig } = await roomWith(createDefaultState());
    const { selected } = tapper(rig, scene);
    const n = Math.ceil(TOUCH_MIN_CSS / mod.getRoomZoom(PHONE_CANVAS.width, PHONE_CANVAS.height));
    expect(potSquare(selected, n), `a ${n}x${n} room-pixel square of taps selects the pot`).toBeDefined();
  }, 30000);

  it('the pot touch area does not overlap the window, and tapping the window still works', async () => {
    const { mod, scene, rig, ready } = await roomWith(createDefaultState());
    const { selected, settle, tap } = tapper(rig, scene);
    const win = windowObject();
    const n = Math.ceil(TOUCH_MIN_CSS / mod.getRoomZoom(PHONE_CANVAS.width, PHONE_CANVAS.height));

    // Every tap within the window's touch area still selects the window.
    const misses: string[] = [];
    for (let y = win.position.y - WINDOW_TAP_RADIUS; y <= win.position.y + WINDOW_TAP_RADIUS; y++) {
      for (let x = win.position.x - WINDOW_TAP_RADIUS; x <= win.position.x + WINDOW_TAP_RADIUS; x++) {
        if (Math.hypot(x - win.position.x, y - win.position.y) > WINDOW_TAP_RADIUS) continue;
        const got = selected(x, y);
        if (got !== 'window') misses.push(`${x},${y} -> ${got ?? 'nothing'}`);
      }
    }
    expect(misses.slice(0, 5)).toEqual([]);

    // The pot's touch square has no room point inside the window's touch area.
    const sq = potSquare(selected, n);
    expect(sq, 'pot touch square').toBeDefined();
    let overlap: string | undefined;
    for (let y = sq!.y0; y < sq!.y0 + n && !overlap; y++) {
      for (let x = sq!.x0; x < sq!.x0 + n && !overlap; x++) {
        if (Math.hypot(x - win.position.x, y - win.position.y) <= WINDOW_TAP_RADIUS) overlap = `${x},${y}`;
      }
    }
    expect(overlap, 'point in both the pot and the window touch areas').toBeUndefined();

    // And a real tap on the window opens it: the boy reaches it and the window hook fires.
    tap(win.position.x, win.position.y);
    settle();
    expect(ready).toContain('window');
  }, 30000);
});

describe("newest tap wins, and the boy always arrives at a usable cell", () => {
  // A free cell far from the table, the pot and the bed, so a walk to any of them is long enough to be mid-walk.
  const FAR_START = { x: 165, y: 135 };
  // The object's "beside" range, as the walk to an object's spot is checked elsewhere in this file.
  const BESIDE = CELL_SIZE * 3;

  beforeEach(() => {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => (storage.has(k) ? storage.get(k)! : null),
      setItem: (k: string, v: string) => void storage.set(k, String(v)),
      removeItem: (k: string) => void storage.delete(k),
      clear: () => storage.clear(),
    });
  });
  afterEach(() => vi.restoreAllMocks());

  const objectAt = (id: string) => {
    const o = boysRoom.objects.find((x) => x.id === id);
    if (!o) throw new Error(`the room has no ${id}`);
    return o;
  };

  /** Free cell centres within the beside range of an object. */
  const freeCentresBeside = (id: string) => {
    const o = objectAt(id);
    const grid = buildGrid(boysRoom);
    const out: { x: number; y: number }[] = [];
    for (let cy = 0; cy < grid.rows; cy++) {
      for (let cx = 0; cx < grid.cols; cx++) {
        if (!isFree(grid, { x: cx, y: cy })) continue;
        const p = { x: cx * CELL_SIZE + CELL_SIZE / 2, y: cy * CELL_SIZE + CELL_SIZE / 2 };
        if (Math.hypot(p.x - o.position.x, p.y - o.position.y) <= BESIDE) out.push(p);
      }
    }
    return out;
  };

  /** A started room scene with the boy at `start`; taps are separate pointer events half a second apart. */
  async function roomAt(start: { x: number; y: number } = FAR_START) {
    const state = createDefaultState();
    state.position = { ...start };
    const { mod, scene, rig } = await makeScene();
    rig.registry.set(mod.GAME_STATE_KEY, state);
    const ready: string[] = [];
    rig.registry.set(mod.ROOM_HOOKS_KEY, {
      onObjectReady: (id: string) => void ready.push(id),
      onDoorReady: () => {},
      onLeaveObject: () => {},
    });
    scene.preload();
    scene.create();
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const tap = (id: string) => {
      now += 500;
      const o = objectAt(id);
      for (const fn of rig.pointerHandlers) fn({ worldX: o.position.x, worldY: o.position.y, x: o.position.x, y: o.position.y });
    };
    const walk = (ticks: number) => {
      for (let i = 0; i < ticks; i++) scene.update(0, 50);
    };
    const settle = () => walk(800);
    return { scene, state, ready, tap, walk, settle };
  }

  /** The boy is drawn on a free cell beside the object, and the sprite has arrived on it. */
  function expectArrivedBeside(scene: any, id: string) {
    const p = scene.walker.position;
    expect({ x: scene.boy.x, y: scene.boy.y }, 'the sprite has arrived on its cell').toEqual(p);
    const cell = { x: Math.floor(p.x / CELL_SIZE), y: Math.floor(p.y / CELL_SIZE) };
    expect(isFree(buildGrid(boysRoom), cell), 'the cell is free').toBe(true);
    const o = objectAt(id);
    expect(Math.hypot(p.x - o.position.x, p.y - o.position.y), `beside the ${id}`).toBeLessThanOrEqual(BESIDE);
  }

  it('the boy arrives at the table, then a bed tap ends at a free cell beside the bed with only the bed line', async () => {
    const { scene, ready, tap, settle } = await roomAt();
    tap('table');
    settle();
    expect(ready).toEqual(['table']);
    tap('bed');
    settle();
    expect(ready).toEqual(['table', 'bed']);
    expectArrivedBeside(scene, 'bed');
  });

  it('the boy walks to the pot, then a bed tap: the pot never arrives and he ends beside the bed', async () => {
    const { scene, state, ready, tap, walk, settle } = await roomAt();
    tap('pot');
    walk(5);
    expect(scene.walker.state, 'the boy is still walking to the pot').toBe('walking');
    tap('bed');
    settle();
    expect(ready).toEqual(['bed']);
    expect(state.pot, 'the cancelled pot tap does not plant the seed').toBe('empty');
    expectArrivedBeside(scene, 'bed');
  });

  it('a bed tap while the boy is still walking to the table cancels the table arrival', async () => {
    const { scene, ready, tap, walk, settle } = await roomAt();
    tap('table');
    walk(5);
    expect(scene.walker.state, 'the boy is still walking to the table').toBe('walking');
    tap('bed');
    settle();
    expect(ready).toEqual(['bed']);
    expectArrivedBeside(scene, 'bed');
  });

  it('a tap on the bed while the boy already stands beside it shows the bed at once, without walking', async () => {
    // The free cell beside the bed that is furthest from it: the boy stands there, not on the nearest spot.
    const beside = freeCentresBeside('bed');
    expect(beside.length).toBeGreaterThan(1);
    const bed = objectAt('bed');
    const farthest = beside.reduce((a, b) =>
      Math.hypot(b.x - bed.position.x, b.y - bed.position.y) > Math.hypot(a.x - bed.position.x, a.y - bed.position.y) ? b : a,
    );
    const { scene, ready, tap, walk } = await roomAt(farthest);
    const before = { ...scene.walker.position };
    tap('bed');
    expect(scene.walker.state, 'no walk is started').toBe('idle');
    walk(1);
    expect(ready).toEqual(['bed']);
    expect(scene.walker.position).toEqual(before);
  });
});

describe('main.ts registration', () => {
  const src = readFileSync(resolve(__dirname, '../main.ts'), 'utf8');

  it('imports and registers RoomScene with the game', () => {
    expect(src).toMatch(/from ['"]\.\/scenes\/RoomScene['"]/);
    expect(src).toMatch(/RoomScene/);
  });

  it('keeps pixel-art mode on', () => {
    expect(src).toMatch(/pixelArt:\s*true/);
  });
});
