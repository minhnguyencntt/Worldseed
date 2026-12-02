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

function makeStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
  };
}

beforeEach(() => {
  const storage = makeStorage();
  const mql = { matches: false, addEventListener: () => {}, removeEventListener: () => {} };
  const matchMedia = vi.fn(() => mql);
  vi.stubGlobal('window', { matchMedia, localStorage: storage });
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('matchMedia', matchMedia);
});
afterEach(() => vi.unstubAllGlobals());

type Which = 'room' | 'garden';

async function boot(which: Which) {
  vi.resetModules();
  const gs = await import('../room/gameState');
  const state = gs.createDefaultState();
  if (which === 'garden') state.screen = 'garden';
  const mod: any = await import(which === 'room' ? './RoomScene' : './GardenScene');
  const scene: any = which === 'room' ? new mod.RoomScene() : new mod.GardenScene();
  const stateKey = which === 'room' ? mod.GAME_STATE_KEY : mod.GARDEN_STATE_KEY;
  const registry = new Map<string, unknown>([[stateKey, state]]);
  const sprites: any[] = [];
  const keys: Record<string, (e: any) => void> = {};
  Object.assign(scene, {
    load: { image: () => {}, spritesheet: () => {} },
    add: {
      image: () => chain(),
      sprite: (x: number, y: number, key: string) => {
        const s = chain({ x, y, key, play: () => {} });
        sprites.push(s);
        return s;
      },
    },
    anims: { create: () => {}, exists: () => true, generateFrameNumbers: () => [] },
    cameras: { main: chain({ getWorldPoint: (x: number, y: number) => ({ x, y }) }) },
    scale: { on: () => {}, off: () => {}, gameSize: { width: 640, height: 360 }, updateBounds: () => {} },
    events: { on: () => {}, once: () => {}, off: () => {} },
    input: {
      on: () => {},
      off: () => {},
      keyboard: { on: (ev: string, fn: any) => void (keys[ev] = fn), off: () => {} },
    },
    game: {
      registry: { get: (k: string) => registry.get(k), set: (k: string, v: unknown) => void registry.set(k, v) },
      canvas: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 360 }) },
    },
  });
  scene.create();
  const boy = sprites.find((s) => s.key === 'boy-idle');
  return { scene, state, boy, keys };
}

const ARROWS: Record<string, string> = {
  left: 'ArrowLeft',
  right: 'ArrowRight',
  up: 'ArrowUp',
  down: 'ArrowDown',
};

describe.each<Which>(['room', 'garden'])('%s scene saves the boy after a walk', (which) => {
  it('holds his position and facing once a step ends', async () => {
    const { scene, state, boy, keys } = await boot(which);
    scene.update(0, 1000);
    let moved: string | undefined;
    for (const dir of ['left', 'right', 'up', 'down']) {
      const before = { x: boy.x, y: boy.y };
      keys.keydown({ key: ARROWS[dir], preventDefault: () => {} });
      for (let i = 0; i < 5; i++) scene.update(0, 1000);
      if (boy.x !== before.x || boy.y !== before.y) {
        moved = dir;
        break;
      }
    }
    expect(moved).toBeDefined();
    expect(state.position).toEqual({ x: boy.x, y: boy.y });
    expect(state.facing).toBe(moved);
  });

  it('holds the facing of the last step after several steps', async () => {
    const { scene, state, boy, keys } = await boot(which);
    scene.update(0, 1000);
    let last: string | undefined;
    for (const dir of ['left', 'up', 'right', 'down', 'left']) {
      const before = { x: boy.x, y: boy.y };
      keys.keydown({ key: ARROWS[dir], preventDefault: () => {} });
      for (let i = 0; i < 5; i++) scene.update(0, 1000);
      if (boy.x !== before.x || boy.y !== before.y) last = dir;
    }
    expect(last).toBeDefined();
    expect(state.position).toEqual({ x: boy.x, y: boy.y });
    expect(state.facing).toBe(last);
  });
});
