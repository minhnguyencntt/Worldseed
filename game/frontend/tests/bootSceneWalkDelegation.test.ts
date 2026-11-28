import { beforeEach, describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import type { CharacterSpec } from '@game/content/schema';
import type { AssetManifest } from '@game/assets/manifest';
import type { SceneObject } from '@game/entities/SceneObject';
import { walkTargetX } from '@game/engine/walkTarget';
import { BootScene } from '../src/phaser/BootScene';
import { createCharacters, type Characters } from '../src/phaser/characters';
import { startBoyWalk } from '../src/phaser/boyWalk';
import boyEntryFixture from './fixtures/boy-sheet-entry.json';

// startBoyWalk is a spy; the rest of boyWalk stays real because BootScene imports its helpers from that module.
vi.mock('../src/phaser/boyWalk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/phaser/boyWalk')>();
  return { ...actual, startBoyWalk: vi.fn() };
});

// Phaser is a browser canvas runtime, so it is replaced with a minimal fake: scene, scenes, animation and input constants.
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
    Animations: { Events: { ANIMATION_COMPLETE: 'animationcomplete' } },
    Cameras: { Scene2D: { Events: { FADE_OUT_COMPLETE: 'camerafadeoutcomplete' } } },
    Input: { Events: { POINTER_OVER: 'pointerover', POINTER_OUT: 'pointerout', POINTER_DOWN: 'pointerdown' } },
    Geom: { Rectangle: Object.assign(vi.fn(), { Contains: vi.fn() }) },
  },
}));

// Content is replaced with empty data; BootScene and characters are tested without bundled content.
vi.mock('../src/runtime/content', () => ({
  world: {},
  scene: {},
  manifest: { assets: [] },
  sceneSpec: {},
}));

const SHEET_KEY = 'character:boy-sheet';

// The boy spec: every state points at the sheet entry, so the boy sprite is drawn from the sheet.
const boySpec = {
  id: 'boy',
  name: 'The Boy',
  position: { x: 0, y: 140 },
  scale: 1,
  layer: 'characters',
  animations: {
    idle: { asset: SHEET_KEY, animation: 'idle' },
    walk: { asset: SHEET_KEY, animation: 'walk-left' },
    interact: { asset: SHEET_KEY, animation: 'interact' },
  },
} as unknown as CharacterSpec;

// Object walk target whose walk x is 320: interaction bounds x 300 plus half of width 40.
const deskSpec = {
  id: 'desk',
  position: { x: 300, y: 0 },
  interactionBounds: { x: 300, y: 0, width: 40, height: 20 },
  actions: [{ id: 'inspect' }],
};
const desk = { spec: deskSpec, isFocused: false } as unknown as SceneObject;

// A boy sprite double with x 0; its chainable setters return the sprite as Phaser does.
function makeSprite() {
  const sprite = {
    x: 0,
    play: vi.fn(),
    once: vi.fn(),
    setOrigin: vi.fn(),
    setScale: vi.fn(),
    setDepth: vi.fn(),
    setInteractive: vi.fn(),
  };
  for (const method of ['setOrigin', 'setScale', 'setDepth', 'setInteractive'] as const) {
    sprite[method].mockReturnValue(sprite);
  }
  return sprite;
}

describe('bootSceneWalkDelegation', () => {
  beforeEach(() => {
    vi.mocked(startBoyWalk).mockClear();
  });

  it('BootScene.walkTo calls startBoyWalk with the target and onArrive and leaves boy.x unchanged', () => {
    // Scenario: Given a BootScene at boy x 0 with a spied boy.x setter and a desk whose walk x is 320,
    // When walkTo(desk, onArrive) is called, Then startBoyWalk is called once with (scene, desk, onArrive),
    // and boy.x is still 0 with no write to it.
    const boot = new BootScene();
    const onArrive = vi.fn();
    const boyXWrites = vi.fn();
    let boyX = 0;
    Object.defineProperty(boot.boy, 'x', {
      get: () => boyX,
      set: (value: number) => { boyXWrites(value); boyX = value; },
      configurable: true,
    });
    expect(walkTargetX(deskSpec)).toBe(320);

    boot.walkTo(desk, onArrive);

    expect(startBoyWalk).toHaveBeenCalledTimes(1);
    expect(startBoyWalk).toHaveBeenCalledWith(boot, desk, onArrive);
    expect(boot.boy.x).toBe(0);
    expect(boyXWrites).not.toHaveBeenCalled();
  });

  it('characters walkTo calls startBoyWalk with the target and onArrive and leaves boy.x unchanged', () => {
    // Scenario: Given the character layer built on a scene with a boy sprite at x 0,
    // When walkTo(320, onArrive) is called, Then startBoyWalk is called once with (scene, 320, onArrive),
    // onArrive is not called synchronously, no tween is started for the numeric walk, and the sprite x stays 0.
    const sprite = makeSprite();
    const tweenAdd = vi.fn();
    const scene = {
      add: { sprite: vi.fn(() => sprite) },
      anims: {
        exists: vi.fn(() => false),
        create: vi.fn(),
        generateFrameNumbers: vi.fn((_key: string, cfg: { frames: number[] }) => cfg.frames),
        remove: vi.fn(),
      },
      textures: { exists: vi.fn(() => true) },
      tweens: { add: tweenAdd },
    };
    const manifest = { version: 1, assets: [JSON.parse(JSON.stringify(boyEntryFixture))] } as unknown as AssetManifest;
    const input = { bindCharacter: vi.fn() };
    const characters: Characters = createCharacters(
      scene as unknown as Phaser.Scene,
      [boySpec],
      manifest,
      (id) => id,
      input as unknown as Parameters<typeof createCharacters>[4],
    );
    const onArrive = vi.fn();

    characters.walkTo(320, onArrive);

    expect(startBoyWalk).toHaveBeenCalledTimes(1);
    expect(startBoyWalk).toHaveBeenCalledWith(scene, 320, onArrive);
    expect(onArrive).not.toHaveBeenCalled();
    expect(tweenAdd).not.toHaveBeenCalled();
    expect(sprite.x).toBe(0);
  });
});
