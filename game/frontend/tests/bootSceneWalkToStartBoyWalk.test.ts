import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BootScene } from '../src/phaser/BootScene';
import { startBoyWalk } from '../src/phaser/boyWalk';
import type { SceneDef, WorldDef } from '@game/state/types';
import type { AssetManifest } from '@game/assets/manifest';
import type { SceneSpec } from '@game/content/schema';
import type { SceneObject } from '@game/entities/SceneObject';

// startBoyWalk is replaced by a spy; the rest of boyWalk stays real so BootScene still builds.
vi.mock('../src/phaser/boyWalk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/phaser/boyWalk')>();
  return { ...actual, startBoyWalk: vi.fn() };
});

// Phaser is a browser canvas runtime; the scene only needs the members BootScene touches.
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

// Bundled content is read at load time; the suite supplies a fixed world, scene, manifest and spec.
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
  const sceneSpec = { id: 'bedroom', objects: [] } as unknown as SceneSpec;
  return { world, scene, manifest, sceneSpec };
});

// The object walk target; walkTo passes it to startBoyWalk unchanged.
const target = {
  spec: { id: 'desk', position: { x: 300, y: 0 }, interactionBounds: { x: 100, y: 0, width: 40, height: 20 }, actions: [] },
} as unknown as SceneObject;

describe('bootSceneWalkToStartBoyWalk', () => {
  beforeEach(() => {
    vi.mocked(startBoyWalk).mockClear();
  });

  it('BootScene.walkTo forwards the scene and the target unchanged to startBoyWalk, with an arrival callback', () => {
    // Given a BootScene and an object walk target, When walkTo is called with that target,
    // Then startBoyWalk is called once with that same scene, that same target and a function as onArrive.
    const scene = new BootScene();

    scene.walkTo(target);

    expect(startBoyWalk).toHaveBeenCalledTimes(1);
    const [calledScene, calledTarget, onArrive] = vi.mocked(startBoyWalk).mock.calls[0];
    expect(calledScene).toBe(scene);
    expect(calledTarget).toBe(target);
    expect(typeof onArrive).toBe('function');
  });

  it('the arrival callback handed to startBoyWalk runs the arrival for the same target', () => {
    // Given BootScene.walkTo was called with a target, When startBoyWalk's arrival callback fires,
    // Then the scene's arrival runs for that same target (arriveAt receives it).
    const scene = new BootScene();
    const arriveAt = vi.spyOn(scene as unknown as { arriveAt(o: SceneObject): void }, 'arriveAt').mockImplementation(() => {});

    scene.walkTo(target);
    const onArrive = vi.mocked(startBoyWalk).mock.calls[0][2];
    onArrive();

    expect(arriveAt).toHaveBeenCalledWith(target);
  });
});
