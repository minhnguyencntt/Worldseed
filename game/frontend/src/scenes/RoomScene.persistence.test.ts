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

function fakeObject(extra: Record<string, unknown> = {}): any {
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

function makeStorage(initial: Record<string, string> = {}) {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
  };
}

async function makeScene() {
  vi.resetModules();
  const mod = await import('./RoomScene');
  const scene: any = new mod.RoomScene();
  const sprites: any[] = [];
  const keyHandlers: Record<string, (e: any) => void> = {};
  Object.assign(scene, {
    load: { image: () => {}, spritesheet: () => {} },
    add: {
      image: () => fakeObject(),
      sprite: (x: number, y: number, key: string) => {
        const s = fakeObject({ x, y, key });
        sprites.push(s);
        return s;
      },
    },
    anims: { create: () => {}, exists: () => true, generateFrameNumbers: () => [] },
    cameras: { main: fakeObject() },
    scale: { on: () => {}, off: () => {}, gameSize: { width: 640, height: 360 }, updateBounds: () => {} },
    events: { on: () => {}, once: () => {}, off: () => {} },
    input: {
      on: () => {},
      off: () => {},
      keyboard: { on: (ev: string, fn: any) => void (keyHandlers[ev] = fn), off: () => {} },
    },
    game: { registry: { get: () => undefined }, canvas: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 360 }) } },
  });
  return { mod, scene, sprites, keyHandlers };
}

let storage: ReturnType<typeof makeStorage>;

function setup(initial: Record<string, string> = {}) {
  storage = makeStorage(initial);
  const mql = { matches: false, addEventListener: () => {}, removeEventListener: () => {} };
  const matchMedia = vi.fn(() => mql);
  vi.stubGlobal('window', { matchMedia, localStorage: storage });
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('matchMedia', matchMedia);
}

beforeEach(() => setup());
afterEach(() => vi.unstubAllGlobals());

function versioned(over: Record<string, unknown> = {}) {
  return JSON.stringify({
    version: 2,
    started: true,
    screen: 'room',
    position: { x: 160, y: 130 },
    facing: 'down',
    dialogueLine: '',
    looted: [],
    inventory: [],
    journal: [],
    ...over,
  });
}

async function savedKey() {
  return (await import('../room/gameState')).STORAGE_KEY;
}

describe('RoomScene restores the saved state on load', () => {
  it('puts the boy at the saved position', async () => {
    const key = await savedKey();
    setup({
      [key]: versioned({ position: { x: 125, y: 105 }, looted: ['bed'] }),
    });
    const { scene, sprites } = await makeScene();
    scene.create();
    const boy = sprites.find((s) => s.key === 'boy-idle');
    expect(boy.x).toBe(125);
    expect(boy.y).toBe(105);
  });

  it('starts a fresh game at the default spot on a first visit', async () => {
    const { scene, sprites } = await makeScene();
    expect(() => scene.create()).not.toThrow();
    const boy = sprites.find((s) => s.key === 'boy-idle');
    expect(boy.x).toBe(160);
    expect(boy.y).toBe(130);
  });

  it('fresh game: state and sprite sit at (160,130), the cell is free, the sprite clears the bird', async () => {
    const { createDefaultState } = await import('../room/gameState');
    const { buildGrid, CELL_SIZE } = await import('../room/walkController');
    const { isFree } = await import('../room/pathfinding');
    const { boysRoom } = await import('../room/rooms/boysRoom');
    const boyData = (await import('../art/boy/boy-idle.json')).default;
    const birdData = (await import('../art/room/bird.json')).default;

    expect(createDefaultState().position).toEqual({ x: 160, y: 130 });

    const { scene, sprites } = await makeScene();
    scene.create();
    const boy = sprites.find((s) => s.key === 'boy-idle');
    const bird = sprites.find((s) => s.key === 'bird');
    expect([boy.x, boy.y]).toEqual([160, 130]);

    const cell = { x: Math.floor(160 / CELL_SIZE), y: Math.floor(130 / CELL_SIZE) };
    expect(isFree(buildGrid(boysRoom), cell)).toBe(true);

    // Bottom-centre anchored sprites.
    const b = { l: boy.x - boyData.frameWidth / 2, r: boy.x + boyData.frameWidth / 2, t: boy.y - boyData.frameHeight, d: boy.y };
    const w = { l: bird.x - birdData.frameWidth / 2, r: bird.x + birdData.frameWidth / 2, t: bird.y - birdData.frameHeight, d: bird.y };
    const overlap = b.l < w.r && b.r > w.l && b.t < w.d && b.d > w.t;
    expect(overlap).toBe(false);
  });

  it('falls back to a fresh game on corrupted saved data without errors', async () => {
    const key = await savedKey();
    setup({ [key]: '{not json' });
    const { scene, sprites } = await makeScene();
    expect(() => scene.create()).not.toThrow();
    const boy = sprites.find((s) => s.key === 'boy-idle');
    expect(boy.x).toBe(160);
    expect(boy.y).toBe(130);
  });

  it('falls back to a fresh game on outdated saved data', async () => {
    const key = await savedKey();
    setup({ [key]: JSON.stringify({ x: 125, y: 105 }) });
    const { scene, sprites } = await makeScene();
    expect(() => scene.create()).not.toThrow();
    const boy = sprites.find((s) => s.key === 'boy-idle');
    expect(boy.x).toBe(160);
    expect(boy.y).toBe(130);
  });
});

describe('RoomScene reads the versioned store', () => {
  it('ignores an unversioned save with a position', async () => {
    const key = await savedKey();
    setup({ [key]: JSON.stringify({ position: { x: 125, y: 105 }, looted: [], inventory: [], journal: [] }) });
    const { scene, sprites } = await makeScene();
    scene.create();
    const boy = sprites.find((s) => s.key === 'boy-idle');
    expect([boy.x, boy.y]).toEqual([160, 130]);
  });
});

describe('RoomScene saves after each action', () => {
  it('saves the new position once the boy has moved, keeping loot and journal', async () => {
    const key = await savedKey();
    // a plain item from the table (coins are counted into the purse on load, so they are not kept as an item)
    const item = { id: 'old-key', name: 'Old Key', description: 'Rusty.', icon: 'old-key' };
    setup({
      [key]: versioned({
        position: { x: 125, y: 105 },
        looted: ['bed'],
        inventory: [item],
        journal: ['Searched the bed.'],
      }),
    });
    const { scene, sprites, keyHandlers } = await makeScene();
    scene.create();
    const boy = sprites.find((s) => s.key === 'boy-idle');
    scene.update(0, 1000);
    keyHandlers.keydown({ key: 'ArrowRight', preventDefault: () => {} });
    scene.update(0, 1000);
    expect(boy.x).not.toBe(125);

    const saved = JSON.parse(storage.getItem(key)!);
    expect(saved.version).toBe(2);
    expect(saved.position).toEqual({ x: boy.x, y: boy.y });
    expect(saved.facing).toBe('right');
    expect(saved.looted).toEqual(['bed']);
    expect(saved.inventory).toEqual([item]);
    expect(saved.journal).toEqual(['Searched the bed.']);
  });
});
