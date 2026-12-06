import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameState } from '../room/gameState';
import { createItem } from '../room/items';
import type { WalkController } from '../room/walkController';
import type { VisitorOutcome } from './RoomScene';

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

/** The scene's private walking state, read by the tests to check where the boy is. */
interface Internals {
  boy: { x: number; y: number };
  walker: WalkController;
}

interface RigOptions {
  /** Boy restored at this room point instead of the default spawn. */
  restore?: { x: number; y: number };
  /** Room with no free cell at all: nothing can be reached. */
  walledIn?: boolean;
  /** Game state shared through the registry, as the app does. */
  shared?: GameState;
}

/** Scene rig that, like Phaser, throws when an animation or texture is used that was never created. */
async function rig(opts: RigOptions = {}) {
  vi.resetModules();
  if (opts.walledIn) {
    vi.doMock('../room/rooms/boysRoom', async (importOriginal) => {
      const real = await importOriginal<typeof import('../room/rooms/boysRoom')>();
      return {
        ...real,
        boysRoom: { ...real.boysRoom, blocked: [{ x: 0, y: 0, width: 320, height: 180 }] },
      };
    });
  } else {
    vi.doUnmock('../room/rooms/boysRoom');
  }
  const mod = await import('./RoomScene');
  const { boysRoom } = await import('../room/rooms/boysRoom');
  const { STORAGE_KEY } = await import('../room/gameState');
  if (opts.restore) {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 2,
        started: true,
        screen: 'room',
        position: opts.restore,
        facing: 'down',
        dialogueLine: '',
        looted: [],
        inventory: [],
        journal: [],
      }),
    );
  }

  const scene = new mod.RoomScene();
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
  const hooks = {
    onObjectReady: vi.fn<(id: string) => void>(),
    onDoorReady: vi.fn<() => void>(),
    onLeaveObject: vi.fn<() => void>(),
    onBackpack: vi.fn<() => void>(),
  };
  const registry = new Map<string, unknown>([[mod.ROOM_HOOKS_KEY, hooks]]);
  if (opts.shared) registry.set(mod.GAME_STATE_KEY, opts.shared);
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
  scene.create();

  let now = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const internals = () => scene as unknown as Internals;
  /** Runs `ticks` frames of 50 ms each. */
  const run = (ticks = 800) => {
    for (let i = 0; i < ticks; i++) scene.update(0, 50);
  };
  /** A tap at a room point, mouse or touch alike: a real touch is never this close in time to the last one. */
  const tap = (x: number, y: number) => {
    now += 500;
    handlers.pointerdown({ worldX: x, worldY: y, x, y });
  };
  const press = (key: string) => {
    keyHandlers.keydown({ key, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => {} });
  };
  return { scene, boysRoom, hooks, internals, run, tap, press, once, boyPos: () => ({ ...internals().boy }) };
}

/** Whether the boy stands on the object's side: a free cell within reach of it. */
function nextTo(boyX: number, boyY: number, o: { x: number; y: number }, cellSize: number): boolean {
  return Math.hypot(boyX - o.x, boyY - o.y) <= cellSize * 3;
}

beforeEach(() => {
  const mql = { matches: false, addEventListener: () => {}, removeEventListener: () => {} };
  const storage = makeStorage();
  vi.stubGlobal('window', { matchMedia: vi.fn(() => mql), localStorage: storage });
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('matchMedia', vi.fn(() => mql));
});
afterEach(() => {
  vi.doUnmock('../room/rooms/boysRoom');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Restored boy's position, far from the bookshelf (about 140 room px away), so a walk takes many frames.
const FAR_START = { x: 165, y: 135 };

describe('visitor request: the boy walks to the object, acts once and reports once', () => {
  it('walks next to the object, then runs the action once and reports its result once', async () => {
    const r = await rig({ restore: FAR_START });
    const { CELL_SIZE } = await import('../room/walkController');
    const bookshelf = r.boysRoom.objects.find((o) => o.id === 'bookshelf')!;
    const order: string[] = [];
    const act = vi.fn(() => {
      order.push('act');
      return 'Behind the books: a folded letter.';
    });
    const report = vi.fn<(o: VisitorOutcome) => void>(() => void order.push('report'));
    r.scene.setVisitorMode(true);
    r.scene.requestObjectAction('bookshelf', { act, report });

    r.run(1);
    expect(r.internals().walker.state).toBe('walking');
    expect(act).not.toHaveBeenCalled();
    expect(report).not.toHaveBeenCalled();

    r.run();
    const boy = r.boyPos();
    expect(nextTo(boy.x, boy.y, bookshelf.position, CELL_SIZE)).toBe(true);
    expect(r.internals().walker.state).toBe('idle');
    expect(act).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith({ status: 'done', result: 'Behind the books: a folded letter.' });
    expect(order).toEqual(['act', 'report']);

    // More time passes: the action and the report do not happen again.
    r.run();
    expect(act).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledTimes(1);
  });

  it('the visitor path does not open the action bar or the door choice', async () => {
    const r = await rig({ restore: FAR_START });
    r.scene.setVisitorMode(true);
    r.scene.requestObjectAction('bookshelf', { act: () => 'ok', report: () => {} });
    r.run();
    expect(r.hooks.onObjectReady).not.toHaveBeenCalled();
    expect(r.hooks.onDoorReady).not.toHaveBeenCalled();
    expect(r.hooks.onLeaveObject).not.toHaveBeenCalled();
  });

  it('a request made after an earlier one finished acts once more, and the earlier one still acts once', async () => {
    const r = await rig({ restore: FAR_START });
    const actA = vi.fn(() => 'A');
    const reportA = vi.fn();
    const actB = vi.fn(() => 'B');
    const reportB = vi.fn();
    r.scene.setVisitorMode(true);
    r.scene.requestObjectAction('bookshelf', { act: actA, report: reportA });
    r.run();
    r.scene.requestObjectAction('bookshelf', { act: actB, report: reportB });
    r.run();
    expect(actA).toHaveBeenCalledTimes(1);
    expect(reportA).toHaveBeenCalledTimes(1);
    expect(actB).toHaveBeenCalledTimes(1);
    expect(reportB).toHaveBeenCalledTimes(1);
    expect(reportB).toHaveBeenCalledWith({ status: 'done', result: 'B' });
  });
});

describe('player taps and keys are ignored in visitor mode', () => {
  it('a tap on an object does not walk the boy, open it or change anything', async () => {
    const r = await rig({ restore: FAR_START });
    r.scene.setVisitorMode(true);
    const before = r.boyPos();
    const map = r.boysRoom.objects.find((o) => o.id === 'map')!;
    r.tap(map.position.x, map.position.y);
    r.run();
    expect(r.internals().walker.state).toBe('idle');
    expect(r.boyPos()).toEqual(before);
    expect(r.hooks.onObjectReady).not.toHaveBeenCalled();
    expect(r.hooks.onLeaveObject).not.toHaveBeenCalled();
    expect(r.hooks.onDoorReady).not.toHaveBeenCalled();
  });

  it('a tap on the floor does not walk the boy', async () => {
    const r = await rig({ restore: FAR_START });
    r.scene.setVisitorMode(true);
    const before = r.boyPos();
    r.tap(30, 160);
    r.run();
    expect(r.internals().walker.state).toBe('idle');
    expect(r.boyPos()).toEqual(before);
    expect(r.hooks.onLeaveObject).not.toHaveBeenCalled();
  });

  it('arrow keys and WASD do not step the boy', async () => {
    const r = await rig({ restore: FAR_START });
    r.scene.setVisitorMode(true);
    const before = r.boyPos();
    for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'a', 'd', 'w', 's']) {
      r.press(key);
      r.run();
    }
    expect(r.internals().walker.state).toBe('idle');
    expect(r.boyPos()).toEqual(before);
    expect(r.internals().walker.cell).toEqual({ x: Math.floor(FAR_START.x / 10), y: Math.floor(FAR_START.y / 10) });
    expect(r.hooks.onLeaveObject).not.toHaveBeenCalled();
  });

  it('a tap during a request neither redirects the walk nor cancels it', async () => {
    const r = await rig({ restore: FAR_START });
    const act = vi.fn(() => 'letter');
    const report = vi.fn();
    r.scene.setVisitorMode(true);
    r.scene.requestObjectAction('bookshelf', { act, report });
    r.run(5);
    r.tap(30, 160);
    r.press('ArrowLeft');
    r.run();
    expect(act).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith({ status: 'done', result: 'letter' });
    expect(r.hooks.onObjectReady).not.toHaveBeenCalled();
    expect(r.hooks.onLeaveObject).not.toHaveBeenCalled();
  });

  it('the Backpack USE on a seed does not walk the boy to the pot or plant it', async () => {
    const { createDefaultState } = await import('../room/gameState');
    // Start on a cell centre, as the boy stands after any walk, so he does not glide on the first frame.
    const shared = { ...createDefaultState(), started: true, position: { ...FAR_START }, inventory: [createItem('seed')] };
    const r = await rig({ shared });
    r.scene.setVisitorMode(true);
    const before = r.boyPos();
    r.scene.useSeedAtPot();
    r.run();
    expect(r.internals().walker.state).toBe('idle');
    expect(r.boyPos()).toEqual(before);
    expect(shared.pot).toBe('empty');
    expect(shared.inventory.some((i) => i.id === 'seed')).toBe(true);
    expect(r.hooks.onLeaveObject).not.toHaveBeenCalled();
  });
});

describe('cancelling a request mid-walk', () => {
  it('stops the walk: no action and no report afterwards', async () => {
    const r = await rig({ restore: FAR_START });
    const { CELL_SIZE } = await import('../room/walkController');
    const bookshelf = r.boysRoom.objects.find((o) => o.id === 'bookshelf')!;
    const act = vi.fn(() => 'letter');
    const report = vi.fn();
    r.scene.setVisitorMode(true);
    const request = r.scene.requestObjectAction('bookshelf', { act, report });
    r.run(10);
    expect(r.internals().walker.state).toBe('walking');
    const midWalk = r.boyPos();
    expect(nextTo(midWalk.x, midWalk.y, bookshelf.position, CELL_SIZE)).toBe(false);

    request.cancel();
    r.run();
    const settled = r.boyPos();
    r.run();
    expect(r.boyPos()).toEqual(settled);
    expect(nextTo(settled.x, settled.y, bookshelf.position, CELL_SIZE)).toBe(false);
    expect(r.internals().walker.state).toBe('idle');
    expect(act).not.toHaveBeenCalled();
    expect(report).not.toHaveBeenCalled();
    expect(r.hooks.onObjectReady).not.toHaveBeenCalled();
  });

  it('cancelling after the report has happened changes nothing', async () => {
    const r = await rig({ restore: FAR_START });
    const act = vi.fn(() => 'letter');
    const report = vi.fn();
    r.scene.setVisitorMode(true);
    const request = r.scene.requestObjectAction('bookshelf', { act, report });
    r.run();
    request.cancel();
    r.run();
    expect(act).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledTimes(1);
  });

  it('a late cancel of an earlier request does not cancel a newer one', async () => {
    const r = await rig({ restore: FAR_START });
    const actA = vi.fn(() => 'A');
    const reportA = vi.fn();
    const actB = vi.fn(() => 'B');
    const reportB = vi.fn();
    r.scene.setVisitorMode(true);
    const requestA = r.scene.requestObjectAction('bookshelf', { act: actA, report: reportA });
    r.run(10);
    requestA.cancel();
    r.scene.requestObjectAction('map', { act: actB, report: reportB });
    requestA.cancel();
    r.run();
    expect(actA).not.toHaveBeenCalled();
    expect(reportA).not.toHaveBeenCalled();
    expect(actB).toHaveBeenCalledTimes(1);
    expect(reportB).toHaveBeenCalledTimes(1);
    expect(reportB).toHaveBeenCalledWith({ status: 'done', result: 'B' });
  });

  it('a request arriving while one is pending is refused at once; the first still finishes once', async () => {
    const r = await rig({ restore: FAR_START });
    const actA = vi.fn(() => 'A');
    const reportA = vi.fn();
    const actB = vi.fn(() => 'B');
    const reportB = vi.fn();
    r.scene.setVisitorMode(true);
    r.scene.requestObjectAction('bookshelf', { act: actA, report: reportA });
    r.run(10);
    r.scene.requestObjectAction('map', { act: actB, report: reportB });
    expect(reportB).toHaveBeenCalledTimes(1);
    expect(reportB).toHaveBeenCalledWith({ status: 'failed', reason: 'busy' });
    r.run();
    r.run();
    expect(actA).toHaveBeenCalledTimes(1);
    expect(reportA).toHaveBeenCalledTimes(1);
    expect(reportA).toHaveBeenCalledWith({ status: 'done', result: 'A' });
    expect(actB).not.toHaveBeenCalled();
    expect(reportB).toHaveBeenCalledTimes(1);
  });

  it('scene shutdown mid-walk: no action and no report afterwards', async () => {
    const r = await rig({ restore: FAR_START });
    const act = vi.fn(() => 'letter');
    const report = vi.fn();
    r.scene.setVisitorMode(true);
    r.scene.requestObjectAction('bookshelf', { act, report });
    r.run(10);
    r.once.shutdown?.();
    r.run();
    expect(act).not.toHaveBeenCalled();
    expect(report).not.toHaveBeenCalled();
  });
});

describe('a request that cannot finish is reported once and never hangs or repeats', () => {
  it('an object the room does not have is reported as failed once, and the boy stays put', async () => {
    const r = await rig({ restore: FAR_START });
    const before = r.boyPos();
    const act = vi.fn(() => 'x');
    const report = vi.fn();
    r.scene.setVisitorMode(true);
    r.scene.requestObjectAction('no-such-object', { act, report });
    r.run();
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith({ status: 'failed', reason: 'unknown-object' });
    expect(act).not.toHaveBeenCalled();
    expect(r.boyPos()).toEqual(before);
  });

  it('an object the boy cannot reach is reported as failed once, with no action', async () => {
    const r = await rig({ restore: FAR_START, walledIn: true });
    const act = vi.fn(() => 'x');
    const report = vi.fn();
    r.scene.setVisitorMode(true);
    r.scene.requestObjectAction('map', { act, report });
    r.run();
    r.run();
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith({ status: 'failed', reason: 'unreachable' });
    expect(act).not.toHaveBeenCalled();
    expect(r.internals().walker.state).toBe('idle');
    expect(r.hooks.onObjectReady).not.toHaveBeenCalled();
  });

  it('an action that is unavailable on arrival is reported as failed once, and nothing repeats', async () => {
    const r = await rig();
    const act = vi.fn(() => null);
    const report = vi.fn();
    r.scene.setVisitorMode(true);
    r.scene.requestObjectAction('map', { act, report });
    r.run();
    expect(act).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith({ status: 'failed', reason: 'unavailable' });
    r.run();
    expect(act).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledTimes(1);
  });
});

describe('normal play is unchanged when visitor mode is off', () => {
  it('a tap on an object walks the boy next to it and opens its action bar once', async () => {
    const r = await rig({ restore: FAR_START });
    const bookshelf = r.boysRoom.objects.find((o) => o.id === 'bookshelf')!;
    r.tap(bookshelf.position.x, bookshelf.position.y);
    r.run();
    expect(r.hooks.onObjectReady).toHaveBeenCalledTimes(1);
    expect(r.hooks.onObjectReady).toHaveBeenCalledWith('bookshelf', expect.any(Number));
  });

  it('an arrow key steps the boy and clears any open object', async () => {
    const r = await rig({ restore: FAR_START });
    const before = r.boyPos();
    r.press('ArrowLeft');
    r.run();
    expect(r.hooks.onLeaveObject).toHaveBeenCalledTimes(1);
    expect(r.boyPos()).not.toEqual(before);
  });

  it('turning visitor mode off gives the player taps and keys back', async () => {
    const r = await rig({ restore: FAR_START });
    r.scene.setVisitorMode(true);
    r.scene.setVisitorMode(false);
    const bookshelf = r.boysRoom.objects.find((o) => o.id === 'bookshelf')!;
    r.tap(bookshelf.position.x, bookshelf.position.y);
    r.run();
    expect(r.hooks.onObjectReady).toHaveBeenCalledWith('bookshelf', expect.any(Number));
  });
});
