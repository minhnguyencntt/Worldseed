import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BootScene } from '../src/phaser/BootScene';
import { cancelBoyWalk, getPendingWalk, startBoyWalk } from '../src/phaser/boyWalk';
import { createInputLayer, type WalkDriver } from '../src/phaser/input';
import type { SceneObject } from '@game/entities/SceneObject';
import type { SceneDef, WorldDef } from '@game/state/types';
import type { AssetManifest } from '@game/assets/manifest';
import type { SceneSpec } from '@game/content/schema';

// startBoyWalk and cancelBoyWalk are spies; the rest of boyWalk stays real, because BootScene
// also builds its session, pending target and arrival helpers from that module.
vi.mock('../src/phaser/boyWalk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/phaser/boyWalk')>();
  return { ...actual, startBoyWalk: vi.fn(), cancelBoyWalk: vi.fn() };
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

// The object's spec: its walk target is the centre of interactionBounds, x = 100 + 40 / 2 = 120.
const deskSpec = {
  id: 'desk',
  position: { x: 50, y: 0 },
  interactionBounds: { x: 100, y: 0, width: 40, height: 20 },
  actions: [{ id: 'inspect' }],
};

// A fake scene object: it records the click handler that createInputLayer registers, and lets the test fire it.
function fakeObject(spec: typeof deskSpec) {
  let onClick: (() => void) | null = null;
  return {
    spec,
    isFocused: false,
    onInteract(fn: () => void) { onClick = fn; },
    onHoverChange() {},
    getBounds() { return { x: 100, y: 0, width: 40, height: 20 }; },
    focus() {},
    blur() {},
    handleKey() {},
    click() { onClick?.(); },
  };
}

// The walkDriver field is private; the test reads it the way BootScene hands it to the input layer.
type BootWithDriver = { walkDriver: WalkDriver };

describe('bootSceneBoyWalkRouting', () => {
  beforeEach(() => {
    vi.mocked(startBoyWalk).mockClear();
    vi.mocked(cancelBoyWalk).mockClear();
  });

  it('a BootScene object click calls startBoyWalk once with the scene, the clicked object and an arrival callback', () => {
    // Scenario: Given a BootScene whose input layer holds a clickable object, When the object is clicked,
    // Then startBoyWalk is called once with that scene, that object and a function as the arrival callback.
    const boot = new BootScene();
    const object = fakeObject(deskSpec);
    const sceneObject = object as unknown as SceneObject;
    createInputLayer({ keyboard: null }, [sceneObject], { scrollX: 0, scrollY: 0, zoom: 1 },
      (boot as unknown as BootWithDriver).walkDriver);

    object.click();

    expect(startBoyWalk).toHaveBeenCalledTimes(1);
    const [scene, target, onArrive] = vi.mocked(startBoyWalk).mock.calls[0];
    expect(scene).toBe(boot);
    expect(target).toBe(sceneObject);
    expect(typeof onArrive).toBe('function');
  });

  it('the click sets the pending walk x to walkTargetX(object), 120, before startBoyWalk runs', () => {
    // Scenario: Given a BootScene whose input layer holds a clickable object with interactionBounds x 100 and width 40,
    // When the object is clicked, Then the pending walk target x is 120, the centre of those bounds.
    const boot = new BootScene();
    const object = fakeObject(deskSpec);
    createInputLayer({ keyboard: null }, [object as unknown as SceneObject], { scrollX: 0, scrollY: 0, zoom: 1 },
      (boot as unknown as BootWithDriver).walkDriver);

    object.click();

    expect(getPendingWalk(boot)?.x).toBe(120);
    expect(getPendingWalk(boot)?.id).toBe('desk');
  });

  it('a BootScene object click does not call cancelBoyWalk', () => {
    // Scenario: Given a BootScene whose input layer holds a clickable object, When the object is clicked,
    // Then cancelBoyWalk is never called, because the click starts a walk rather than cancelling one.
    const boot = new BootScene();
    const object = fakeObject(deskSpec);
    createInputLayer({ keyboard: null }, [object as unknown as SceneObject], { scrollX: 0, scrollY: 0, zoom: 1 },
      (boot as unknown as BootWithDriver).walkDriver);

    object.click();

    expect(cancelBoyWalk).not.toHaveBeenCalled();
  });
});
