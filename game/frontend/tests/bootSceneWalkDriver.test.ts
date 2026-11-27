import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BootScene } from '../src/phaser/BootScene';
import { startBoyWalk } from '../src/phaser/boyWalk';
import type { SceneDef, WorldDef } from '@game/state/types';
import type { AssetManifest } from '@game/assets/manifest';
import type { SceneSpec } from '@game/content/schema';

// The walk entry point is replaced by a spy; the rest of boyWalk stays real so BootScene still builds.
vi.mock('../src/phaser/boyWalk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/phaser/boyWalk')>();
  return { ...actual, startBoyWalk: vi.fn() };
});

// Phaser is a browser canvas runtime; the scene only needs the members BootScene touches in its constructor.
vi.mock('phaser', () => ({
  default: {
    Scene: class {
      events = { once: vi.fn() };
      tweens = { killAll: vi.fn() };
      anims = { remove: vi.fn() };
      textures = { remove: vi.fn() };
      input = { keyboard: { on: vi.fn(), off: vi.fn() } };
      scale = { width: 320, height: 240 };
      cameras = { main: { off: vi.fn(), fadeIn: vi.fn() } };
      add = {
        rectangle: vi.fn(() => ({})),
        image: vi.fn(() => ({})),
        text: vi.fn(() => ({})),
        particles: vi.fn(() => ({})),
      };
    },
    Scenes: { Events: { SHUTDOWN: 'shutdown' } },
    Cameras: { Scene2D: { Events: { FADE_OUT_COMPLETE: 'camerafadeoutcomplete' } } },
    Input: { Events: { POINTER_OVER: 'pointerover', POINTER_OUT: 'pointerout', POINTER_DOWN: 'pointerdown' } },
    Geom: { Rectangle: Object.assign(vi.fn(), { Contains: vi.fn() }) },
  },
}));

// Bundled content is read via import.meta.glob; the suite supplies a fixed world, scene, manifest and spec.
vi.mock('../src/runtime/content', (): {
  world: WorldDef;
  scene: SceneDef;
  manifest: AssetManifest;
  sceneSpec: SceneSpec;
} => {
  const world: WorldDef = {
    id: 'test-world',
    title: 'Test World',
    startScene: 'bedroom',
    scenes: ['bedroom'],
    characters: [{ id: 'boy', name: 'Boy' }],
    flags: [],
  };
  const scene: SceneDef = {
    id: 'bedroom',
    title: 'Bedroom',
    openingDialogue: 'intro',
    dialogue: [],
    objects: [],
    characters: [],
  } as unknown as SceneDef;
  const manifest = { version: 1, assets: [] } as unknown as AssetManifest;
  const sceneSpec = { id: 'bedroom' } as unknown as SceneSpec;
  return { world, scene, manifest, sceneSpec };
});

// The walkDriver field is private; the test reads it the way BootScene's input layer receives it.
type WalkDriverLike = { start(target: number, onArrive: () => void): void };

describe('bootSceneWalkDriver', () => {
  beforeEach(() => {
    vi.mocked(startBoyWalk).mockClear();
  });

  it('walkDriver.start delegates to startBoyWalk once with the scene, the target and the arrival callback', () => {
    // Scenario: Given a BootScene, When walkDriver.start is called with a target and a spy callback,
    // Then startBoyWalk is called once with that scene, that target and that same callback.
    const boot = new BootScene();
    const walkDriver = (boot as unknown as { walkDriver: WalkDriverLike }).walkDriver;
    const target = 120;
    const spy = vi.fn();

    walkDriver.start(target, spy);

    expect(startBoyWalk).toHaveBeenCalledTimes(1);
    expect(startBoyWalk).toHaveBeenCalledWith(boot, target, spy);
  });
});
