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

type Kind = 'mouse' | 'touch';
const pointer = (kind: Kind, x: number, y: number) => ({
  worldX: x,
  worldY: y,
  x: x * 2,
  y: y * 2,
  wasTouch: kind === 'touch',
  event: { pointerType: kind },
});

async function rig() {
  const objects: string[] = [];
  const doors: string[] = [];
  const made = await makeScene({
    onObjectReady: (id: string) => void objects.push(id),
    onDoorReady: () => void doors.push('door'),
    onLeaveObject: () => {},
  });
  made.scene.create();
  let now = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const settle = () => {
    for (let i = 0; i < 800; i++) made.scene.update(0, 50);
  };
  const tap = (kind: Kind, x: number, y: number) => {
    now += 500;
    made.handlers.pointerdown(pointer(kind, x, y));
    settle();
  };
  return { ...made, objects, doors, tap, settle };
}

describe('every interactive object opens when tapped by mouse or touch', async () => {
  const { boysRoom } = await import('../room/rooms/boysRoom');
  const ids = boysRoom.objects.filter((o) => o.id !== 'door').map((o) => o.id);
  expect(ids).toContain('map');

  for (const kind of ['mouse', 'touch'] as Kind[]) {
    for (const id of ids) {
      it(`${kind} tap on ${id} fires the object hook once for ${id}`, async () => {
        const { boysRoom, tap, objects, doors } = await rig();
        const o = boysRoom.objects.find((x) => x.id === id)!;
        tap(kind, o.position.x, o.position.y);
        expect(objects).toEqual([id]);
        expect(doors).toEqual([]);
      });
    }

    it(`${kind} tap on the door fires the door hook once and no object hook`, async () => {
      const { boysRoom, tap, objects, doors } = await rig();
      const d = boysRoom.objects.find((x) => x.id === 'door')!;
      tap(kind, d.position.x, d.position.y);
      expect(doors).toEqual(['door']);
      expect(objects).toEqual([]);
    });
  }

  it('a touch that also arrives as a duplicate mouse event a few ms later fires once', async () => {
    const { boysRoom, handlers, settle, objects } = await rig();
    const o = boysRoom.objects.find((x) => x.id === 'map')!;
    let now = 9000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    handlers.pointerdown(pointer('touch', o.position.x, o.position.y));
    now += 5;
    handlers.pointerdown(pointer('mouse', o.position.x, o.position.y));
    settle();
    expect(objects).toEqual(['map']);
  });
});

describe('boy restored at (165,135) reaches every object and the floor', () => {
  async function restoredRig() {
    const { STORAGE_KEY } = await import('../room/gameState');
    // A save loadState accepts: version 2 and started, so the boy starts at the saved spot.
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 2,
        started: true,
        screen: 'room',
        position: { x: 165, y: 135 },
        facing: 'down',
        dialogueLine: '',
        looted: [],
        inventory: [],
        journal: [],
      }),
    );
    return rig();
  }

  it('the restored save is accepted by loadState and the boy starts at the saved position', async () => {
    const { loadState } = await import('../room/gameState');
    await restoredRig();
    const state = loadState();
    expect(state.started).toBe(true);
    expect(state.position).toEqual({ x: 165, y: 135 });
  });

  const targets = ['map', 'bookshelf', 'bed', 'table', 'wardrobe', 'pillow'];
  for (const id of targets) {
    it(`tap on ${id} ends on a free cell beside it and fires the ready hook once`, async () => {
      const { boysRoom, tap, objects, scene } = await restoredRig();
      const { buildGrid, CELL_SIZE } = await import('../room/walkController');
      const { isFree } = await import('../room/pathfinding');
      expect(scene.walker.position).toEqual({ x: 165, y: 135 });
      const o = boysRoom.objects.find((x) => x.id === id)!;
      tap('touch', o.position.x, o.position.y);
      expect(objects).toEqual([id]);
      const p = scene.walker.position;
      const cell = { x: Math.floor(p.x / CELL_SIZE), y: Math.floor(p.y / CELL_SIZE) };
      expect(isFree(buildGrid(boysRoom), cell)).toBe(true);
      expect(Math.hypot(p.x - o.position.x, p.y - o.position.y)).toBeLessThanOrEqual(CELL_SIZE * 3);
    });
  }

  for (const spot of [{ x: 30, y: 160 }, { x: 250, y: 150 }, { x: 60, y: 60 }]) {
    it(`floor tap at (${spot.x},${spot.y}) ends at the nearest free cell`, async () => {
      const { boysRoom, tap, objects, scene } = await restoredRig();
      const { buildGrid, CELL_SIZE } = await import('../room/walkController');
      const { nearestFreeCell } = await import('../room/pathfinding');
      const want = nearestFreeCell(buildGrid(boysRoom), {
        x: Math.floor(spot.x / CELL_SIZE),
        y: Math.floor(spot.y / CELL_SIZE),
      })!;
      tap('mouse', spot.x, spot.y);
      const p = scene.walker.position;
      expect({ x: Math.floor(p.x / CELL_SIZE), y: Math.floor(p.y / CELL_SIZE) }).toEqual(want);
      expect(objects).toEqual([]);
    });
  }
});

describe('a tap always ends with the tapped object, and a later tap replaces an earlier pending one', () => {
  it('a table tap, then a bed tap once the table walk has ended: each tap ends at its own object', async () => {
    const { boysRoom, tap, objects } = await rig();
    const table = boysRoom.objects.find((x) => x.id === 'table')!;
    const bed = boysRoom.objects.find((x) => x.id === 'bed')!;
    tap('touch', table.position.x, table.position.y);
    tap('touch', bed.position.x, bed.position.y);
    expect(objects).toEqual(['table', 'bed']);
  });

  it('a second object tapped while the boy still walks to a first: the first never arrives', async () => {
    const { boysRoom, handlers, scene, settle, objects } = await rig();
    const table = boysRoom.objects.find((x) => x.id === 'table')!;
    const bed = boysRoom.objects.find((x) => x.id === 'bed')!;
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    now += 500;
    handlers.pointerdown(pointer('touch', table.position.x, table.position.y));
    for (let i = 0; i < 10; i++) scene.update(0, 50);
    expect(scene.walker.state).toBe('walking');
    now += 500;
    handlers.pointerdown(pointer('touch', bed.position.x, bed.position.y));
    settle();
    expect(objects).toEqual(['bed']);
  });

  it('a table tap while the boy already stands next to the table ends with the table', async () => {
    const { boysRoom, tap, objects, settle } = await rig();
    const table = boysRoom.objects.find((x) => x.id === 'table')!;
    tap('touch', table.position.x, table.position.y);
    settle();
    tap('touch', table.position.x, table.position.y);
    expect(objects).toEqual(['table', 'table']);
  });

  it('the bed tap right after a pot tap: the pot is never reported after the bed arrives', async () => {
    const { boysRoom, handlers, scene, settle, objects } = await rig();
    const pot = boysRoom.objects.find((x) => x.id === 'pot')!;
    const bed = boysRoom.objects.find((x) => x.id === 'bed')!;
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    now += 500;
    handlers.pointerdown(pointer('touch', pot.position.x, pot.position.y));
    scene.update(0, 50);
    now += 500;
    handlers.pointerdown(pointer('touch', bed.position.x, bed.position.y));
    settle();
    expect(objects).toEqual(['bed']);
  });
});

describe('the walk from the table and a newer tap during a walk', () => {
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

  it('the boy just arrived at the table, then the bed is tapped: he reaches a free cell beside the bed and the bed fires', async () => {
    const { boysRoom, tap, objects, scene } = await rig();
    const table = boysRoom.objects.find((x) => x.id === 'table')!;
    const bed = boysRoom.objects.find((x) => x.id === 'bed')!;
    tap('touch', table.position.x, table.position.y);
    expect(objects).toEqual(['table']);
    await expectBoyBesideObject(scene, boysRoom, 'table');
    tap('touch', bed.position.x, bed.position.y);
    expect(objects).toEqual(['table', 'bed']);
    await expectBoyBesideObject(scene, boysRoom, 'bed');
  });

  it('a bed tap while the boy walks to the flower pot: only the bed arrives, beside the bed', async () => {
    const { boysRoom, handlers, scene, settle, objects } = await rig();
    const pot = boysRoom.objects.find((x) => x.id === 'pot')!;
    const bed = boysRoom.objects.find((x) => x.id === 'bed')!;
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    now += 500;
    handlers.pointerdown(pointer('touch', pot.position.x, pot.position.y));
    for (let i = 0; i < 3; i++) scene.update(0, 50);
    expect(scene.walker.state).toBe('walking');
    now += 500;
    handlers.pointerdown(pointer('touch', bed.position.x, bed.position.y));
    settle();
    expect(objects).toEqual(['bed']);
    await expectBoyBesideObject(scene, boysRoom, 'bed');
  });

  it('a bookshelf tap while the boy walks to the table: only the bookshelf arrives, beside the bookshelf', async () => {
    const { boysRoom, handlers, scene, settle, objects } = await rig();
    const table = boysRoom.objects.find((x) => x.id === 'table')!;
    const shelf = boysRoom.objects.find((x) => x.id === 'bookshelf')!;
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    now += 500;
    handlers.pointerdown(pointer('touch', table.position.x, table.position.y));
    for (let i = 0; i < 3; i++) scene.update(0, 50);
    expect(scene.walker.state).toBe('walking');
    now += 500;
    handlers.pointerdown(pointer('touch', shelf.position.x, shelf.position.y));
    settle();
    expect(objects).toEqual(['bookshelf']);
    await expectBoyBesideObject(scene, boysRoom, 'bookshelf');
  });
});

describe('the latest tap wins at several delays into an earlier walk', () => {
  /** A rig with a clock that moves 500 ms per press, and a fresh save for each run. */
  async function tapRig() {
    localStorage.clear();
    const made = await rig();
    let now = 20000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const press = (kind: Kind, x: number, y: number) => {
      now += 500;
      made.handlers.pointerdown(pointer(kind, x, y));
    };
    return { ...made, press };
  }

  /** Updates the boy needs from a fresh start to arrive at the object he is sent to. */
  async function updatesToArrive(id: string): Promise<number> {
    const { boysRoom, press, objects, scene } = await tapRig();
    const o = boysRoom.objects.find((x) => x.id === id)!;
    press('touch', o.position.x, o.position.y);
    let n = 0;
    while (!objects.includes(id) && n < 2000) {
      scene.update(0, 50);
      n++;
    }
    expect(objects).toEqual([id]);
    return n;
  }

  const pairs: [string, string][] = [
    ['table', 'bed'],
    ['bed', 'table'],
    ['pot', 'bookshelf'],
    ['bookshelf', 'table'],
  ];
  for (const [first, second] of pairs) {
    it(`a ${second} tap during the walk to ${first}, at several delays: only ${second} arrives`, async () => {
      const n = await updatesToArrive(first);
      expect(n, `${first} is a real walk`).toBeGreaterThan(3);
      const delays = [...new Set([0, 1, Math.floor(n / 2), n - 1])];
      for (const k of delays) {
        const { boysRoom, press, objects, scene, settle } = await tapRig();
        const a = boysRoom.objects.find((x) => x.id === first)!;
        const b = boysRoom.objects.find((x) => x.id === second)!;
        press('touch', a.position.x, a.position.y);
        for (let i = 0; i < k; i++) scene.update(0, 50);
        expect(objects, `${first} has not arrived after ${k} updates`).toEqual([]);
        press('touch', b.position.x, b.position.y);
        settle();
        expect(objects, `${second} tapped after ${k} updates of the ${first} walk`).toEqual([second]);
      }
    });
  }
});

describe('a walk that ends with no path still shows the latest tapped object', () => {
  /** The boy is saved inside the top wall, so no cell he can leave from is free: every walk has no path. */
  async function stuckRig() {
    const { createDefaultState, saveState } = await import('../room/gameState');
    localStorage.clear();
    // A save loadState accepts (version 2, started); an unversioned save is a fresh game with the boy at the spawn.
    saveState({ ...createDefaultState(), started: true, screen: 'room', position: { x: 100, y: 20 } });
    return rig().then(async (made) => {
      // loadState accepts the no-path save and the boy starts at the saved spot.
      const { loadState } = await import('../room/gameState');
      expect(loadState().started).toBe(true);
      expect(loadState().position).toEqual({ x: 100, y: 20 });
      let now = 20000;
      vi.spyOn(performance, 'now').mockImplementation(() => now);
      const press = (kind: Kind, x: number, y: number) => {
        now += 500;
        made.handlers.pointerdown(pointer(kind, x, y));
      };
      return { ...made, press };
    });
  }

  it('a tap on the table with no path shows the table line after the next update', async () => {
    const { boysRoom, press, objects, settle, scene } = await stuckRig();
    const table = boysRoom.objects.find((x) => x.id === 'table')!;
    press('touch', table.position.x, table.position.y);
    expect(scene.walker.state).toBe('idle');
    settle();
    expect(objects).toEqual(['table']);
  });

  it('a table tap then a bed tap, both with no path and before any update: only the bed shows', async () => {
    const { boysRoom, press, objects, settle } = await stuckRig();
    const table = boysRoom.objects.find((x) => x.id === 'table')!;
    const bed = boysRoom.objects.find((x) => x.id === 'bed')!;
    press('touch', table.position.x, table.position.y);
    press('touch', bed.position.x, bed.position.y);
    settle();
    expect(objects).toEqual(['bed']);
  });
});
