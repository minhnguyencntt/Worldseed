import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
    scale: Object.assign(emitter('scale'), { width, height, gameSize: { width, height } }),
    events: emitter('events'),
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
