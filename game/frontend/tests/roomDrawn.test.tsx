// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Spec: REQ-035 / UNIT-070. The real App and the real BootScene run; only Phaser, the game factory,
// fonts, sound and the network are faked. The fake scene records every sprite it is asked to draw.

type Rec = {
  kind: 'image' | 'sprite' | 'particles' | 'text' | 'rectangle';
  key: string;
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
  visible: boolean;
  alpha: number;
  handlers: Record<string, Array<() => void>>;
  [k: string]: unknown;
};

const h = vi.hoisted(() => ({
  recs: [] as Array<Record<string, unknown>>,
  scenes: [] as Array<Record<string, unknown>>,
  sizes: {
    'objects/bed': [96, 52],
    'objects/desk': [80, 44],
    'objects/computer': [24, 22],
    'objects/lamp': [12, 24],
    'objects/bookshelf': [40, 72],
    'objects/window': [48, 40],
    'objects/poster': [32, 44],
    'objects/plant': [28, 44],
    'objects/rug': [120, 40],
    'objects/door': [36, 68],
    'objects/secret-door': [32, 64],
    'room/background': [480, 270],
  } as Record<string, number[]>,
}));

vi.mock('phaser', () => {
  const make = (kind: string, x: number, y: number, key: string): Record<string, unknown> => {
    const [w, hgt] = h.sizes[key] ?? [32, 48];
    const obj: Record<string, unknown> = {
      kind, key, x, y, width: w, height: hgt, depth: 0, visible: true, alpha: 1, handlers: {},
      anims: { currentAnim: { key: 'idle' } },
    };
    const chain = (name: string, fn: (...a: never[]) => void) => {
      obj[name] = vi.fn((...a: never[]) => { fn(...a); return obj; });
    };
    chain('setOrigin', () => {});
    chain('setScale', () => {});
    chain('setDisplaySize', (...a: unknown[]) => { obj.width = a[0]; obj.height = a[1]; });
    chain('setDepth', (...a: unknown[]) => { obj.depth = a[0]; });
    chain('setAlpha', (...a: unknown[]) => { obj.alpha = a[0]; });
    chain('setVisible', (...a: unknown[]) => { obj.visible = a[0]; });
    chain('setBlendMode', () => {});
    chain('setInteractive', () => {});
    chain('setTint', () => {});
    chain('clearTint', () => {});
    chain('setFlipX', () => {});
    chain('setTexture', () => {});
    chain('setFrame', () => {});
    chain('removeAllListeners', () => {});
    chain('off', () => {});
    chain('once', () => {});
    chain('play', () => {});
    chain('stop', () => {});
    chain('on', (...a: unknown[]) => {
      const handlers = obj.handlers as Record<string, Array<() => void>>;
      (handlers[a[0] as string] ??= []).push(a[1] as () => void);
    });
    obj.getBounds = vi.fn(() => ({ x: obj.x, y: obj.y, width: obj.width, height: obj.height }));
    obj.destroy = vi.fn(() => { obj.destroyed = true; });
    h.recs.push(obj);
    return obj;
  };
  return {
    default: {
      AUTO: 0,
      Scale: { FIT: 3, CENTER_BOTH: 1 },
      Game: class {},
      Scene: class {
        events = { once: vi.fn(), on: vi.fn(), off: vi.fn() };
        game = { canvas: { getBoundingClientRect: vi.fn(() => ({ left: 0, top: 0, width: 480, height: 270 })) } };
        tweens = { killAll: vi.fn(), add: vi.fn() };
        anims = { remove: vi.fn(), exists: vi.fn(() => false), create: vi.fn(), generateFrameNumbers: vi.fn(() => []) };
        textures = { remove: vi.fn(), exists: vi.fn(() => true) };
        input = { keyboard: { on: vi.fn(), off: vi.fn() }, on: vi.fn(), off: vi.fn() };
        sound = { add: vi.fn(() => ({ play: vi.fn(), pause: vi.fn(), resume: vi.fn(), isPaused: false, isPlaying: true })) };
        scale = { width: 480, height: 270 };
        cameras = { main: { off: vi.fn(), fadeIn: vi.fn(), scrollX: 0, scrollY: 0, zoom: 1 } };
        add = {
          image: vi.fn((x: number, y: number, key: string) => make('image', x, y, key)),
          sprite: vi.fn((x: number, y: number, key: string) => make('sprite', x, y, key)),
          particles: vi.fn((x: number, y: number, key: string) => make('particles', x, y, key)),
          text: vi.fn((x: number, y: number) => make('text', x, y, '')),
          rectangle: vi.fn((x: number, y: number) => make('rectangle', x, y, '')),
        };
      },
      Scenes: { Events: { SHUTDOWN: 'shutdown', DESTROY: 'destroy' } },
      Animations: { Events: { ANIMATION_COMPLETE: 'animationcomplete' } },
      Cameras: { Scene2D: { Events: { FADE_OUT_COMPLETE: 'camerafadeoutcomplete' } } },
      Input: { Events: { POINTER_OVER: 'pointerover', POINTER_OUT: 'pointerout', POINTER_DOWN: 'pointerdown' } },
      Geom: { Rectangle: Object.assign(vi.fn(), { Contains: vi.fn() }) },
    },
  };
});

// The game factory builds the real scene classes it is given on a fake game and runs create().
vi.mock('../src/phaser/createGame', () => ({
  createGame: (_parent: HTMLElement, scenes: Array<new () => Record<string, unknown>>) => {
    const Scene = scenes[0];
    const scene = new Scene();
    h.scenes.push(scene);
    (scene.create as () => void)();
    return {
      destroy: vi.fn(),
      canvas: (scene.game as { canvas: unknown }).canvas,
      scale: { setZoom: vi.fn(), refresh: vi.fn(), displaySize: { width: 480, height: 270 } },
    };
  },
}));
vi.mock('../src/theme/loadFonts', () => ({ loadFonts: () => Promise.resolve() }));
vi.mock('../src/runtime/sfx', () => ({ play: vi.fn() }));
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });

import App from '../src/App';
import { useGameStore } from '../src/store/gameStore';
import { useUiStore } from '../src/store/uiStore';
import { useSessionStore } from '../src/store/sessionStore';
import { phaserToReact } from '../src/phaser/events';
import { getPendingWalk } from '../src/phaser/boyWalk';
import { EFFECT_MAX_ALPHA } from '../src/phaser/effectContext';
import { RUG_DEPTH, boyDepth, objectDepth } from '../src/layout/roomDepth';
import { BOY_FEET_Y, OBJECT_SCALE, ROOM_OBJECT_SIZES, baseY, spriteBounds } from '../src/layout/roomLayout';
import { scene as bedroom, sceneSpec, manifest as roomManifest } from '../src/runtime/content';
import { walkTargetX } from '@game/engine/walkTarget';

const recs = (): Rec[] => h.recs as unknown as Rec[];
const sprites = (): Rec[] => recs().filter((r) => r.kind === 'image' || r.kind === 'sprite');
const spriteFor = (key: string): Rec | undefined => sprites().find((r) => r.key === key && !r.destroyed);
const BOY_KEY = 'character:boy-sheet';
const VISIBLE_KEYS = [
  'objects/bed', 'objects/bookshelf', 'objects/desk', 'objects/computer', 'objects/window', 'objects/door',
];
const SIZES: Array<[number, number]> = [[375, 812], [1440, 900]];

function setViewport(width: number, height: number): void {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
  window.dispatchEvent(new Event('resize'));
}

async function mountRoom(width: number, height: number): Promise<Record<string, unknown>> {
  setViewport(width, height);
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'BEGIN' }));
  await waitFor(() => expect(h.scenes.length).toBe(1));
  act(() => {
    useUiStore.getState().setCanvasLayout({ left: 0, top: 0, zoom: 1, dpr: 1 });
  });
  return h.scenes[0];
}

describe('room drawn with objects and the boy in depth order', () => {
  beforeEach(() => {
    h.recs.length = 0;
    h.scenes.length = 0;
    useGameStore.setState({ state: null, focusedObjectId: null });
    useSessionStore.getState().reset();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it.each(SIZES)('draws bed, bookshelf, desk, old computer, window, door and the boy at %ix%i', async (w, hh) => {
    await mountRoom(w, hh);

    for (const key of VISIBLE_KEYS) {
      const s = spriteFor(key);
      expect(s, `sprite for ${key}`).toBeDefined();
      expect(s?.visible).toBe(true);
      const spec = bedroom.objects.find((o) => o.asset === key);
      expect(s?.x).toBe(spec?.position?.x);
      expect(s?.y).toBe(spec?.position?.y);
      expect(OBJECT_SCALE).toBe(1);
      expect(ROOM_OBJECT_SIZES[key]).toBeDefined();
    }
    const boy = spriteFor(BOY_KEY);
    expect(boy, 'boy sprite').toBeDefined();
    expect(boy?.visible).toBe(true);
  });

  it.each(SIZES)('does not draw the secret door before the search at %ix%i', async (w, hh) => {
    await mountRoom(w, hh);
    const flags = () => useGameStore.getState().state?.flags as Record<string, boolean> | undefined;
    expect(flags()?.secret_door_open ?? false).toBeFalsy();

    const before = spriteFor('objects/secret-door');
    expect(before === undefined || before.visible === false).toBe(true);

    // The bookshelf search sets the secret_door_open flag.
    act(() => {
      useGameStore.getState().setState((prev) => ({
        ...prev,
        flags: { ...(prev.flags as Record<string, boolean>), secret_door_open: true },
      }));
    });

    const after = spriteFor('objects/secret-door');
    expect(after).toBeDefined();
    expect(after?.visible).toBe(true);
  });

  it.each(SIZES)('orders rug, objects and boy by depth at %ix%i', async (w, hh) => {
    await mountRoom(w, hh);

    const rug = spriteFor('objects/rug');
    expect(rug?.depth).toBe(RUG_DEPTH);

    const objectKeys = [...VISIBLE_KEYS, 'objects/lamp', 'objects/plant', 'objects/poster'];
    for (const key of objectKeys) {
      const s = spriteFor(key);
      expect(s, `sprite for ${key}`).toBeDefined();
      const spec = bedroom.objects.find((o) => o.asset === key);
      const box = spriteBounds({ x: spec!.position!.x, y: spec!.position!.y }, { x: 0, y: 0 }, OBJECT_SCALE, ROOM_OBJECT_SIZES[key]);
      expect(s?.depth).toBe(objectDepth(box));
      expect(s?.depth).toBe(baseY(box));
      expect(s!.depth).toBeGreaterThan(rug!.depth);
    }

    const boy = spriteFor(BOY_KEY);
    expect(boy?.depth).toBe(boyDepth(BOY_FEET_Y));

    const desk = bedroom.objects.find((o) => o.asset === 'objects/desk')!;
    const deskBase = desk.position!.y + ROOM_OBJECT_SIZES['objects/desk'].height;
    expect(BOY_FEET_Y).toBeGreaterThan(deskBase);
    expect(boy!.depth).toBeGreaterThan(spriteFor('objects/desk')!.depth);
  });

  it.each(SIZES)('effects are above sprites with low alpha at %ix%i', async (w, hh) => {
    await mountRoom(w, hh);

    const effects = recs().filter(
      (r) => r.kind === 'particles' || (r.kind === 'image' && r.key.startsWith('scene:effect')),
    );
    expect(effects.length).toBeGreaterThan(0);
    const spriteDepths = [...VISIBLE_KEYS, 'objects/lamp', 'objects/plant', 'objects/poster', BOY_KEY]
      .map((k) => spriteFor(k)?.depth)
      .filter((d): d is number => d !== undefined);
    const maxSprite = Math.max(...spriteDepths);
    expect(spriteDepths.length).toBe(VISIBLE_KEYS.length + 4);
    expect(EFFECT_MAX_ALPHA).toBeLessThanOrEqual(0.35);
    for (const e of effects) {
      expect(e.depth).toBeGreaterThan(maxSprite);
      expect(e.alpha).toBeLessThanOrEqual(EFFECT_MAX_ALPHA);
    }
  });

  it.each(SIZES)('tapping an object opens its actions and starts the walk at %ix%i', async (w, hh) => {
    const bootScene = await mountRoom(w, hh);
    const desk = bedroom.objects.find((o) => o.id === 'desk')!;
    const deskSprite = spriteFor('objects/desk');
    expect(deskSprite).toBeDefined();

    act(() => {
      for (const fn of deskSprite!.handlers.pointerdown ?? []) fn();
    });

    expect(getPendingWalk(bootScene as never)?.x).toBe(walkTargetX(desk));

    // The boy walks to the desk; on arrival the overlay opens with the desk actions.
    act(() => {
      for (let i = 0; i < 60; i++) (bootScene.update as (t: number, d: number) => void)(i * 100, 100);
    });
    act(() => {
      phaserToReact.emit('objectHover', { id: 'desk', bounds: { x: desk.position!.x, y: desk.position!.y, width: 80, height: 44 } });
    });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Inspect Desk' })).toBeInTheDocument());
  });
  it.each(SIZES)('new objects are inside the room, barely overlap, and Inspect logs its text at %ix%i', async (w, hh) => {
    const bootScene = await mountRoom(w, hh);
    const ids = ['toy-chest', 'wardrobe', 'nightstand', 'backpack'];
    const bg = roomManifest.assets.find((a) => a.id === 'room/background')!.dimensions!;
    const specs = ids.map((id) => {
      const o = sceneSpec.objects.find((x) => x.id === id);
      expect(o, `scene object ${id}`).toBeDefined();
      return o!;
    });

    // Then each object's bounds lie inside the background
    const boxes = specs.map((o) => o.interactionBounds!);
    for (const [i, b] of boxes.entries()) {
      expect(b, `bounds of ${ids[i]}`).toBeDefined();
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(bg.width);
      expect(b.y + b.height).toBeLessThanOrEqual(bg.height);
    }
    // And pairwise overlap is at most 4 px on one axis or in area terms
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const ox = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
        const oy = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
        expect(ox <= 4 || oy <= 4, `${ids[i]} overlaps ${ids[j]} by ${ox}x${oy}`).toBe(true);
      }
    }

    // And tapping each object, choosing Inspect, appends its Inspect text to the story panel
    for (const o of specs) {
      const sprite = spriteFor(o.asset as string);
      expect(sprite, `sprite for ${o.id}`).toBeDefined();
      act(() => { for (const fn of sprite!.handlers.pointerdown ?? []) fn(); });
      act(() => {
        for (let i = 0; i < 60; i++) (bootScene.update as (t: number, d: number) => void)(i * 100, 100);
      });
      act(() => {
        phaserToReact.emit('objectHover', { id: o.id, bounds: o.interactionBounds! });
      });
      const btn = await screen.findByRole('button', { name: `Inspect ${o.name}` });
      fireEvent.click(btn);
      const inspect = o.actions.find((a) => a.id === 'inspect')!;
      const text = (inspect.events as Array<{ type: string; text?: string }>).find(
        (e) => e.type === 'show_text' || e.type === 'say',
      )!.text!;
      const tab = screen.queryByRole('tab', { name: 'Journey log' });
      if (tab) {
        fireEvent.click(tab);
        await waitFor(() => expect(document.body.textContent).toContain(text));
      } else {
        expect(JSON.stringify(useSessionStore.getState().storyLog)).toContain(JSON.stringify(text).slice(1, -1));
      }
    }
  });
});
