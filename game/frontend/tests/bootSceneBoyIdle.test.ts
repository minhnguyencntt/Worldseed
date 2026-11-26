import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState } from '@game/state/gameState';
import { useGameStore } from '../src/store/gameStore';
import { BootScene } from '../src/phaser/BootScene';
import type { SceneDef, WorldDef } from '@game/state/types';
import type { AssetManifest } from '@game/assets/manifest';
import type { SceneSpec } from '@game/content/schema';
import { scene, world } from '../src/runtime/content';

// Phaser is a browser canvas runtime, so it is replaced with doubles. The scene double carries a
// fake loader (on/once/off/isLoading) whose 'complete' event the test fires by hand, and a boy
// sprite whose play is a spy. No timers, canvas, app or browser are started.
// Holds the play spy of every character:boy-sheet sprite the scene double creates. BootScene rebinds
// play while createCharacters runs, so the original spy is captured here at creation time.
const boyPlaySpies = vi.hoisted(() => [] as Array<ReturnType<typeof vi.fn>>);

vi.mock('phaser', () => {
  // Every fake game object returns itself from its chainable setters so Phaser call chains resolve.
  const fakeGameObject = (): Record<string, unknown> => {
    const obj: Record<string, unknown> = {};
    for (const method of [
      'setOrigin',
      'setDepth',
      'setScale',
      'setInteractive',
      'setVisible',
      'setTint',
      'clearTint',
      'on',
      'off',
      'once',
      'removeAllListeners',
      'play',
    ]) {
      obj[method] = vi.fn(() => obj);
    }
    obj.destroy = vi.fn();
    return obj;
  };
  // Graphics double used by the preloader to generate the fallback texture.
  const fakeGraphics = (): Record<string, unknown> => {
    const g: Record<string, unknown> = {};
    for (const method of ['fillStyle', 'fillRect']) g[method] = vi.fn(() => g);
    g.generateTexture = vi.fn();
    g.destroy = vi.fn();
    return g;
  };
  return {
    default: {
      Scene: class {
        events = { once: vi.fn() };
        tweens = { killAll: vi.fn() };
        scale = { width: 320, height: 240 };
        cameras = { main: { off: vi.fn(), fadeIn: vi.fn() } };
        input = { keyboard: null };
        textures = { exists: vi.fn(() => true), remove: vi.fn() };
        anims = {
          remove: vi.fn(),
          exists: vi.fn(() => false),
          create: vi.fn(),
          generateFrameNumbers: vi.fn(() => []),
        };
        // Fake Phaser loader: complete listeners are captured so the test can fire preload completion.
        load = {
          on: vi.fn(),
          off: vi.fn(),
          once: vi.fn(),
          image: vi.fn(),
          spritesheet: vi.fn(),
          isLoading: vi.fn(() => true),
        };
        make = { graphics: vi.fn(() => fakeGraphics()) };
        add = {
          sprite: vi.fn((_x: number, _y: number, key: string) => {
            const obj = fakeGameObject();
            if (key === 'character:boy-sheet') boyPlaySpies.push(obj.play as ReturnType<typeof vi.fn>);
            return obj;
          }),
          rectangle: vi.fn(() => fakeGameObject()),
          image: vi.fn(() => fakeGameObject()),
          text: vi.fn(() => fakeGameObject()),
          particles: vi.fn(() => fakeGameObject()),
        };
      },
      Scenes: { Events: { SHUTDOWN: 'shutdown' } },
      Cameras: { Scene2D: { Events: { FADE_OUT_COMPLETE: 'camerafadeoutcomplete' } } },
      Input: {
        Events: { POINTER_OVER: 'pointerover', POINTER_OUT: 'pointerout', POINTER_DOWN: 'pointerdown' },
      },
      Animations: { Events: { ANIMATION_COMPLETE: 'animationcomplete' } },
      Geom: { Rectangle: Object.assign(vi.fn(), { Contains: vi.fn() }) },
    },
  };
});

// Content is a fixed world and scene with one boy character whose idle, walk and interact clips all
// live on character:boy-sheet, matching the live bedroom content.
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
    flags: ['door_open'],
  };
  const scene = {
    id: 'bedroom',
    title: 'Bedroom',
    openingDialogue: 'intro',
    dialogue: [],
    objects: [],
    characters: [
      {
        id: 'boy',
        name: 'The Boy',
        position: { x: 150, y: 140 },
        scale: 1,
        layer: 'characters',
        animations: {
          idle: { asset: 'character:boy-sheet', animation: 'idle' },
          walk: { asset: 'character:boy-sheet', animation: 'walk-left' },
          interact: { asset: 'character:boy-sheet', animation: 'interact' },
        },
      },
    ],
  } as unknown as SceneDef;
  const manifest: AssetManifest = {
    assets: [
      {
        id: 'character:boy-sheet',
        path: 'boy-sheet.png',
        type: 'spritesheet',
        frames: { frameWidth: 32, frameHeight: 48, frameCount: 13 },
        animations: {
          idle: { frames: [0, 1], frameRate: 4, repeat: -1 },
          'walk-right': { frames: [2, 3, 4, 5], frameRate: 8, repeat: -1 },
          'walk-left': { frames: [6, 7, 8, 9], frameRate: 8, repeat: -1 },
          interact: { frames: [10, 11, 12], frameRate: 8, repeat: 0 },
        },
        origin: { x: 0.5, y: 1 },
      },
    ],
  } as unknown as AssetManifest;
  const sceneSpec = scene as unknown as SceneSpec;
  return { world, scene, manifest, sceneSpec };
});

const makeState = () => createInitialState(world, scene);

type Spy = ReturnType<typeof vi.fn>;

// Returns the original play spy of the boy sprite BootScene.create() built from character:boy-sheet.
function boyPlaySpy(): Spy {
  const spy = boyPlaySpies[0];
  if (!spy) throw new Error('no sprite was added for character:boy-sheet');
  return spy;
}

// Fires the 'complete' listener BootScene registered on the fake loader, i.e. preload completion.
function completePreload(boot: BootScene): void {
  const once = boot.load.once as unknown as Spy;
  const call = once.mock.calls.find((c: unknown[]) => c[0] === 'complete');
  if (!call) throw new Error("BootScene did not register a 'complete' listener on the loader");
  (call[1] as () => void)();
}

describe('bootSceneBoyIdle tests', () => {
  beforeEach(() => {
    // The clock is faked; the create and preload path under test does not depend on timers.
    vi.useFakeTimers();
    boyPlaySpies.length = 0;
    useGameStore.setState({ state: makeState() });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('loops_idle_after_preload: starts idle with repeat -1 only after preload completes', () => {
    // Given a BootScene whose loader is still loading, with the boy sprite built from character:boy-sheet
    const boot = new BootScene();
    boot.preload();
    boot.create();
    const play = boyPlaySpy();

    // The boy sprite is created from the character:boy-sheet texture
    const addSprite = boot.add.sprite as unknown as Spy;
    expect(addSprite.mock.calls.some((c: unknown[]) => c[2] === 'character:boy-sheet')).toBe(true);

    // Before preload completion, play is not called on the boy sprite
    expect(play).not.toHaveBeenCalled();

    // When the loader fires its complete event
    completePreload(boot);

    // Then play is called exactly once with key 'idle' and repeat -1, and no other key
    expect(play).toHaveBeenCalledWith({ key: 'idle', repeat: -1 });
    expect(play).toHaveBeenCalledTimes(1);
  });

  it('starts_no_other_boy_animation_at_scene_start: only the idle loop is started on the boy sprite', () => {
    // Given a BootScene whose boy sprite is built from character:boy-sheet while preload is loading
    const boot = new BootScene();
    boot.preload();
    boot.create();
    const play = boyPlaySpy();

    // When preload completes
    completePreload(boot);

    // Then every animation started on the boy sprite at scene start is the idle loop
    expect(play.mock.calls).toEqual([[{ key: 'idle', repeat: -1 }]]);
    // And no string-keyed animation (walk, interact or a prefixed key) was started on it
    expect(play.mock.calls.some((c: unknown[]) => typeof c[0] === 'string')).toBe(false);
  });
});
