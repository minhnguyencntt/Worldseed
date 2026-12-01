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

describe('door tap: the choice opens once per tap, also after LOOK OUTSIDE and BACK', () => {
  async function run(door: { x: number; y: number }, scene: any, tap: any, ready: string[]) {
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    return { tapOnce: () => {
      const before = ready.length;
      now += 120; // a quick but real second tap, well after the first
      tap(door.x, door.y);
      for (let i = 0; i < 600 && ready.length === before; i++) scene.update(0, 50);
      // keep running: the same tap must never report twice
      for (let i = 0; i < 40; i++) scene.update(0, 50);
      return ready.length - before;
    } };
  }

  it('reports the door exactly once for each of five quick taps', async () => {
    const ready: string[] = [];
    const { scene, boysRoom, tap } = await makeScene({ onDoorReady: () => void ready.push('door'), onObjectReady: () => {}, onLeaveObject: () => {} });
    scene.create();
    const door = boysRoom.objects.find((o) => o.id === 'door')!.position;
    const { tapOnce } = await run(door, scene, tap, ready);
    for (let i = 1; i <= 5; i++) expect(tapOnce(), `tap ${i}`).toBe(1);
  });

  it('after the scene shuts down and starts again, five taps still give five choices and nothing doubles', async () => {
    const ready: string[] = [];
    const { scene, boysRoom, tap, once, handlers } = await makeScene({ onDoorReady: () => void ready.push('door'), onObjectReady: () => {}, onLeaveObject: () => {} });
    scene.create();
    once.shutdown?.();
    expect(handlers.pointerdown, 'pointer listener removed on shutdown').toBeUndefined();
    scene.create();
    const door = boysRoom.objects.find((o) => o.id === 'door')!.position;
    const { tapOnce } = await run(door, scene, tap, ready);
    for (let i = 1; i <= 5; i++) expect(tapOnce(), `tap ${i}`).toBe(1);
  });

  it('a tap while the boy already stands at the door reports at once, exactly once, and five taps give five choices', async () => {
    const ready: string[] = [];
    const { scene, boysRoom, tap } = await makeScene({ onDoorReady: () => void ready.push('door'), onObjectReady: () => {}, onLeaveObject: () => {} });
    scene.create();
    const door = boysRoom.objects.find((o) => o.id === 'door')!.position;
    const { tapOnce } = await run(door, scene, tap, ready);
    expect(tapOnce(), 'walk to the door').toBe(1);
    // the boy now stands at the door with the choice closed
    for (let i = 1; i <= 5; i++) {
      const before = ready.length;
      tap(door.x, door.y);
      scene.update(0, 50); // a single frame: no walk-to-door completion is pending
      expect(ready.length - before, `tap ${i} reports in the first frame`).toBe(1);
      for (let f = 0; f < 40; f++) scene.update(0, 50);
      expect(ready.length - before, `tap ${i} reports exactly once`).toBe(1);
    }
    expect(ready.length).toBe(6);
  });
});

describe('door tap: the boy stops on doorWalkTarget(room), not on the door prop', () => {
  const rig = async () => {
    const ready: { x: number; y: number }[] = [];
    const made = await makeScene({ onDoorReady: () => {}, onObjectReady: () => {}, onLeaveObject: () => {} });
    const { doorWalkTarget } = await import('../room/rooms/boysRoom');
    const hooks = { onDoorReady: () => void ready.push({ x: made.scene.boy.x, y: made.scene.boy.y }), onObjectReady: () => {}, onLeaveObject: () => {} };
    made.scene.game.registry.set((await import('./RoomScene')).ROOM_HOOKS_KEY, hooks);
    made.scene.create();
    return { ...made, ready, target: doorWalkTarget(made.boysRoom) };
  };

  it('a tap from elsewhere ends at (165,175) with onDoorReady called exactly once', async () => {
    const { scene, boysRoom, tap, ready, target } = await rig();
    expect(target).toEqual({ x: 165, y: 175 });
    vi.spyOn(performance, 'now').mockReturnValue(5000);
    const door = boysRoom.objects.find((o) => o.id === 'door')!.position;
    tap(door.x, door.y);
    for (let i = 0; i < 800; i++) scene.update(0, 50);
    expect({ x: scene.boy.x, y: scene.boy.y }).toEqual(target);
    expect(ready).toEqual([target]);
  });

  it('with the boy already at (165,175), five taps give exactly five calls', async () => {
    const { scene, boysRoom, tap, ready, target } = await rig();
    let now = 5000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const door = boysRoom.objects.find((o) => o.id === 'door')!.position;
    now += 200;
    tap(door.x, door.y);
    for (let i = 0; i < 800; i++) scene.update(0, 50);
    expect(ready.length).toBe(1);
    for (let n = 1; n <= 5; n++) {
      now += 200;
      tap(door.x, door.y);
      for (let i = 0; i < 40; i++) scene.update(0, 50);
      expect(ready.length, `after tap ${n}`).toBe(1 + n);
      expect({ x: scene.boy.x, y: scene.boy.y }).toEqual(target);
    }
  });
});
