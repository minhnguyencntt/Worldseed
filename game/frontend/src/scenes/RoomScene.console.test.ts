import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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

const FRONTEND = resolve(__dirname, '../..');

describe('room load: no failed requests', () => {
  const html = readFileSync(resolve(FRONTEND, 'index.html'), 'utf8');

  it('declares an icon, or ships a favicon file, so the browser does not request a missing /favicon.ico', () => {
    const link = html.match(/<link[^>]*rel=["'](?:shortcut )?icon["'][^>]*>/i)?.[0];
    if (link) {
      const href = link.match(/href=["']([^"']+)["']/i)?.[1] ?? '';
      expect(href).not.toBe('');
      if (!href.startsWith('data:')) {
        const file = href.startsWith('/src/')
          ? resolve(FRONTEND, href.slice(1))
          : resolve(FRONTEND, 'public', href.replace(/^\//, ''));
        expect(existsSync(file), `icon file ${href} must exist`).toBe(true);
      }
    } else {
      expect(existsSync(resolve(FRONTEND, 'public/favicon.ico'))).toBe(true);
    }
  });

  it('every file the index preloads exists', () => {
    for (const m of html.matchAll(/<link[^>]*rel=["']preload["'][^>]*href=["']([^"']+)["']/gi)) {
      const href = m[1];
      const file = href.startsWith('/src/') ? resolve(FRONTEND, href.slice(1)) : resolve(FRONTEND, 'public', href.replace(/^\//, ''));
      expect(existsSync(file), `${href} must exist`).toBe(true);
    }
  });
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
      off: () => {},
      keyboard: { on: (ev: string, fn: any) => void (keyHandlers[ev] = fn), off: () => {} },
    },
    game: {
      registry: { get: (k: string) => registry.get(k), set: (k: string, v: unknown) => void registry.set(k, v) },
      canvas: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 360 }) },
    },
  });
  const tap = (roomX: number, roomY: number) =>
    handlers.pointerdown({ worldX: roomX, worldY: roomY });
  return { scene, boysRoom, tap, keyHandlers };
}

let errors: unknown[][];

beforeEach(() => {
  const mql = { matches: false, addEventListener: () => {}, removeEventListener: () => {} };
  const matchMedia = vi.fn(() => mql);
  const storage = makeStorage();
  vi.stubGlobal('window', { matchMedia, localStorage: storage });
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('matchMedia', matchMedia);
  errors = [];
  vi.spyOn(console, 'error').mockImplementation((...a) => void errors.push(a));
  vi.spyOn(console, 'warn').mockImplementation((...a) => void errors.push(a));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('object tap: the boy arrives without console errors', () => {
  it('walks to every object and reports it, with nothing thrown or logged', async () => {
    const { boysRoom } = await import('../room/rooms/boysRoom');
    for (const object of boysRoom.objects) {
      const ready: string[] = [];
      const backpack: string[] = [];
      const { scene, tap } = await makeScene({
        onObjectReady: (id) => void ready.push(id),
        onDoorReady: () => void ready.push('door'),
        onBackpack: () => void backpack.push('backpack'),
        onLeaveObject: () => {},
      });
      scene.create();
      expect(() => {
        tap(object.position.x, object.position.y);
        for (let i = 0; i < 600 && ready.length + backpack.length === 0; i++) scene.update(0, 50);
      }, `tap on ${object.id}`).not.toThrow();
      expect(ready.length + backpack.length, `boy reaches ${object.id}`).toBe(1);
      expect(errors, `console output after tapping ${object.id}`).toEqual([]);
    }
  });

  it('keeps animating after arrival without console errors', async () => {
    const ready: string[] = [];
    const { scene, boysRoom, tap } = await makeScene({
      onObjectReady: (id) => void ready.push(id),
        onDoorReady: () => void ready.push('door'),
      onLeaveObject: () => {},
    });
    scene.create();
    const table = boysRoom.objects.find((o) => o.id === 'table')!;
    tap(table.position.x, table.position.y);
    for (let i = 0; i < 600; i++) scene.update(0, 50);
    expect(ready).toEqual(['table']);
    expect(errors).toEqual([]);
  });
});
