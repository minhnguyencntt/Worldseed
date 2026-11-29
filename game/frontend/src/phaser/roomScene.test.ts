// UNIT-1065 (REQ-518): the bedroom scene uses room/background and manifest ids only. Phaser is mocked.
import { describe, it, expect, vi } from 'vitest';
import type { SceneObject } from '@game/entities/SceneObject';

vi.mock('phaser', () => ({
  default: { AUTO: 0, Scale: { FIT: 3, CENTER_BOTH: 1 }, Scene: class {} },
  Scene: class {},
}));

const captured = vi.hoisted(() => ({ spec: null as unknown, content: null as unknown }));

vi.mock('./effectContext', () => ({
  createPhaserEffectContext: vi.fn(() => ({ createEffect: vi.fn() })),
}));
vi.mock('../runtime/sfx', () => ({ play: vi.fn() }));
vi.mock('./renderContext', () => ({ createPhaserRenderContext: vi.fn(() => ({})) }));
vi.mock('@game/engine/buildEffects', () => ({
  buildEffects: vi.fn((_ctx: unknown, content: unknown) => {
    captured.content = content;
    return [];
  }),
  destroyEffects: vi.fn(),
}));
vi.mock('@game/engine/buildScene', () => ({
  buildScene: vi.fn((_ctx: unknown, spec: unknown) => {
    captured.spec = spec;
    return [];
  }),
}));

import { createInputLayer, type InputPlugin, type ScenePointer, type ScenePointerDown, type ScenePointerUp } from './input';
import { play } from '../runtime/sfx';
import { FLOOR_BOTTOM_Y, FLOOR_TOP_Y } from '../layout/roomLayout';
import { GAME_HEIGHT, GAME_WIDTH } from './config';
import { createSceneBuild } from './buildScene';
import { restoreBoyFromSession } from './BootScene';
import { FLOOR_MIN_X, FLOOR_MAX_X, reportBoyPosition } from './boyWalk';
import { FLOOR_TOP_Y, FLOOR_BOTTOM_Y } from '../layout/roomLayout';
import { useSessionStore } from '../store/sessionStore';
import { buildGameConfig } from './config';
import { planPreload } from '@game/engine/planPreload';
import { scene, sceneSpec, manifest } from '../runtime/content';
import {
  SIDE_GAP_PX,
  sideStopX,
  startBoyWalk,
  advanceBoyWalk,
  getPendingWalk,
  createBoyWalkSession,
  clampFloorX,
  clampFloorY,
  type BoyWalkScene,
} from './boyWalk';
import { spriteBounds, baseY, ROOM_OBJECT_SIZES, ROOM_W, ROOM_H } from '../layout/roomLayout';
import { labelAnchor } from '../ui-layout/labelAnchor';
import {
  clampFloorY, nearestFloorPoint, FLOOR_MAX_X, WALK_SPEED_PX_PER_S,
  startBoyWalk, advanceBoyWalk, createBoyWalkSession, type BoyWalkScene,
} from './boyWalk';
import { ROOM_W, FLOOR_TOP_Y, FLOOR_BOTTOM_Y } from '../layout/roomLayout';

const OLD_IDS = [
  'room/wall',
  'room/wainscot',
  'room/floor',
  'room/rug',
  'room/desk',
  'room/computer',
  'room/lamp',
  'room/plant',
  'room/poster',
  'room/bookshelf',
  'room/bed',
  'room/door',
  'room/window',
  'scene:effect-glow',
  'scene:effect-shaft',
  'scene:effect-door-light',
  'scene:effect-ambient-tint',
  'scene:effect-vignette',
  'ui/hover-frame',
];

describe('bedroom scene', () => {
  it('scene uses room/background and no old room ids', () => {
    // Given the bedroom scene and the real manifest,
    // When the scene is built and the preload is planned,
    // Then the background is room/background, every object asset is in the manifest and no old id appears.
    const build = createSceneBuild({} as never, (id) => id, scene, sceneSpec);
    const manifestIds = new Set(manifest.assets.map((a) => a.id));

    expect(scene.objects.find((o) => o.id === 'room-background')?.asset).toBe('room/background');
    expect(manifestIds.has('room/background')).toBe(true);
    for (const obj of scene.objects) {
      if (obj.asset !== undefined) expect(manifestIds.has(obj.asset), `${obj.id} -> ${obj.asset}`).toBe(true);
    }

    const plan = planPreload(scene, manifest);
    expect(plan.load).toContain('room/background');
    expect(plan.unknown).toEqual([]);

    const built = JSON.stringify([captured.spec, captured.content, plan]);
    for (const old of OLD_IDS) expect(built.includes(`"${old}"`), old).toBe(false);
    expect(build.objects).toEqual([]);
  });
});

describe('buildGameConfig', () => {
  it('buildGameConfig sets pixel-art sampling', () => {
    // Given Phaser is mocked, When the game config is built,
    // Then render uses pixelArt, no antialias and rounded pixels.
    const config = buildGameConfig({} as HTMLElement, [], 2);
    expect(config.render?.pixelArt).toBe(true);
    expect(config.render?.antialias).toBe(false);
    expect(config.render?.roundPixels).toBe(true);
  });
});

describe('floor band', () => {
  it('clampFloorY and nearestFloorPoint use the roomLayout band', () => {
    // Given the roomLayout floor band, When y is clamped and a floor point is resolved,
    // Then y stays in FLOOR_TOP_Y..FLOOR_BOTTOM_Y, the max x is ROOM_W and a non-finite x gives null.
    expect(clampFloorY(FLOOR_TOP_Y - 50)).toBe(FLOOR_TOP_Y);
    expect(clampFloorY(FLOOR_BOTTOM_Y + 50)).toBe(FLOOR_BOTTOM_Y);
    expect(FLOOR_MAX_X).toBe(ROOM_W);
    expect(nearestFloorPoint(NaN, 10)).toBeNull();
  });

  it('walk keeps feet y inside the band at 60 px/s', () => {
    // Given a boy at (10, FLOOR_TOP_Y) and a walk to x 200 with a target y below the band,
    // When the walk advances in 0.1 s steps,
    // Then each step moves x by at most 6 px, y stays in the band and the walk ends at FLOOR_BOTTOM_Y.
    const boy = { x: 10, y: FLOOR_TOP_Y, facing: 'right' as const, walkTo: vi.fn() };
    const fake = {
      boy,
      session: createBoyWalkSession(),
      stepper: { tick: vi.fn(), stop: vi.fn() },
      characters: null,
    } as unknown as BoyWalkScene;
    expect(WALK_SPEED_PX_PER_S).toBe(60);
    startBoyWalk(fake, 200, () => {}, FLOOR_BOTTOM_Y + 100);
    for (let i = 0; i < 400 && boy.x !== 200; i++) {
      const before = boy.x;
      advanceBoyWalk(fake, 0.1);
      expect(Math.abs(boy.x - before)).toBeLessThanOrEqual(6.0001);
      expect(boy.y).toBeGreaterThanOrEqual(FLOOR_TOP_Y);
      expect(boy.y).toBeLessThanOrEqual(FLOOR_BOTTOM_Y);
    }
    expect(boy.x).toBe(200);
    expect(boy.y).toBe(FLOOR_BOTTOM_Y);
  });
});

describe('saved boy position', () => {
  const DEFAULT_X = 100;
  const DEFAULT_Y = 240;
  const fakeScene = () => ({ boy: { x: DEFAULT_X, y: DEFAULT_Y, facing: 'right' } }) as never as {
    boy: { x: number; y: number; facing: string };
  };
  const restore = (x: number, facing = 'left') => {
    useSessionStore.setState({ boy: { x, facing } as never });
    const scene = fakeScene();
    restoreBoyFromSession(scene as never);
    return scene;
  };

  it('restoreBoyFromSession clamps to the floor band', () => {
    // Given a saved boy x outside, inside or not finite,
    // When the boy is restored, Then outside x moves to the nearest floor point, inside is unchanged and NaN keeps the default start.
    const far = restore(FLOOR_MAX_X + 500);
    expect(far.boy.x).toBe(FLOOR_MAX_X);
    expect(far.boy.y).toBeGreaterThanOrEqual(FLOOR_TOP_Y);
    expect(far.boy.y).toBeLessThanOrEqual(FLOOR_BOTTOM_Y);

    expect(restore(-40).boy.x).toBe(FLOOR_MIN_X);

    const inside = restore(200);
    expect(inside.boy.x).toBe(200);
    expect(inside.boy.y).toBeGreaterThanOrEqual(FLOOR_TOP_Y);
    expect(inside.boy.y).toBeLessThanOrEqual(FLOOR_BOTTOM_Y);
    expect(inside.boy.facing).toBe('left');

    let nan = fakeScene();
    expect(() => {
      nan = restore(Number.NaN);
    }).not.toThrow();
    expect(nan.boy.x).toBe(DEFAULT_X);
    expect(nan.boy.y).toBe(DEFAULT_Y);
  });

  it('saved boy holds only x and facing', () => {
    // Given a boy standing at a floor point, When his position is reported,
    // Then the saved boy has exactly the keys x and facing.
    const scene = { ...fakeScene(), session: { seq: 0 } };
    reportBoyPosition(scene as never);
    expect(Object.keys(useSessionStore.getState().boy as object).sort()).toEqual(['facing', 'x']);
  });
});

describe('floor tap mapping at zoom 2', () => {
  // A fake scene input plugin, a canvas rect at zoom 2 and walk spies (walkTo and walkToX share the same call log).
  function setup() {
    const down: ScenePointerDown[] = [];
    const up: ScenePointerUp[] = [];
    const plugin = {
      keyboard: { on: vi.fn(), off: vi.fn() },
      on: (e: string, fn: ScenePointerDown) => { (e === 'pointerdown' ? down : up).push(fn); },
      off: vi.fn(),
    } as unknown as InputPlugin;
    const walkCalls: unknown[][] = [];
    const record = (...args: unknown[]): void => { walkCalls.push(args); };
    const walk = {
      setTarget: vi.fn(),
      start: vi.fn(),
      walkTo: vi.fn(record),
      walkToX: vi.fn(record),
      clearPendingWalk: vi.fn(),
    };
    const canvas = {
      getBoundingClientRect: () => ({ left: 0, top: 0, width: GAME_WIDTH * 2, height: GAME_HEIGHT * 2 }),
    };
    const layer = createInputLayer(plugin, [] as unknown as SceneObject[], undefined, walk as never, canvas as never);
    const tap = (cx: number, cy: number): void => {
      const p = { worldX: cx / 2, event: { clientX: cx, clientY: cy, target: canvas } } as unknown as ScenePointer;
      down.forEach((fn) => fn(p, []));
      up.forEach((fn) => fn(p, []));
    };
    return { layer, tap, walkCalls };
  }

  it('floor tap at zoom 2 walks to mapped point', () => {
    // Given an input layer on a canvas at zoom 2 and a walk spy,
    // When the floor is tapped below the band at game x 100,
    // Then the boy walks to (100, FLOOR_BOTTOM_Y).
    vi.mocked(play).mockClear();
    const { layer, tap, walkCalls } = setup();
    tap(2 * 100, 2 * (FLOOR_BOTTOM_Y + 40));
    expect(walkCalls).toEqual([[100, FLOOR_BOTTOM_Y]]);
    layer.destroy();
  });

  it('wall tap starts no walk', () => {
    // Given the same setup, When the wall above FLOOR_TOP_Y is tapped,
    // Then no walk starts and no click sound plays.
    vi.mocked(play).mockClear();
    const { layer, tap, walkCalls } = setup();
    tap(2 * 100, 2 * (FLOOR_TOP_Y - 10));
    expect(walkCalls).toEqual([]);
    expect(play).not.toHaveBeenCalled();
    layer.destroy();
  });
});

function bedWalk(boyX: number) {
  const spec = sceneSpec.objects.find((o) => o.id === 'bed')!;
  const bounds = spriteBounds(spec.position, { x: 0, y: 0 }, spec.scale, ROOM_OBJECT_SIZES[spec.asset]);
  const object = { spec } as never;
  const walkArgs: unknown[][] = [];
  const game = {
    boy: { x: boyX, facing: 'right' as const, walkTo: vi.fn((...args: unknown[]) => { walkArgs.push(args); }) },
    session: createBoyWalkSession(),
    characters: { play: vi.fn() },
  };
  return { spec, bounds, object, game: game as unknown as BoyWalkScene & typeof game, walkArgs };
}

describe('object walk (REQ-525)', () => {
  it('object walk stops SIDE_GAP_PX from sprite bounds', () => {
    // Given a room object with the boy left of it,
    // When the side stop is computed and the walk starts,
    // Then x is SIDE_GAP_PX left of the sprite bounds and the walk y is clampFloorY(baseY(object)).
    const { bounds, object, game, walkArgs } = bedWalk(0);
    expect(sideStopX(object, 0)).toBe(bounds.x - SIDE_GAP_PX);

    startBoyWalk(game, object, vi.fn());

    const expectedY = clampFloorY(baseY(bounds));
    const args = walkArgs[0] ?? [];
    const pendingY = (getPendingWalk(game) as { y?: number } | undefined)?.y;
    expect(args[0]).toBe(clampFloorX(bounds.x - SIDE_GAP_PX));
    expect(args[2] ?? pendingY).toBe(expectedY);
  });

  it('arrival focuses the object and the menu anchor is within 24 px', () => {
    // Given an object walk with an onArrive spy,
    // When the boy walks to arrival,
    // Then onArrive fires once and the label anchor lies within 24 px of the sprite bounds.
    const { bounds, object, game } = bedWalk(0);
    const onArrive = vi.fn();
    startBoyWalk(game, object, onArrive);
    for (let i = 0; i < 100; i++) advanceBoyWalk(game, 1);
    expect(onArrive).toHaveBeenCalledTimes(1);

    const canvas = { x: 0, y: 0, width: ROOM_W, height: ROOM_H };
    const p = labelAnchor(bounds, canvas, null, { width: 16, height: 8 });
    const dx = Math.max(bounds.x - p.x, 0, p.x - (bounds.x + bounds.width));
    const dy = Math.max(bounds.y - p.y, 0, p.y - (bounds.y + bounds.height));
    expect(Math.hypot(dx, dy)).toBeLessThanOrEqual(24);
  });
});
