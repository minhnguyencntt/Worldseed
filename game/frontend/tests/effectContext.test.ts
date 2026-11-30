import { describe, it, expect, vi } from 'vitest';
import type Phaser from 'phaser';
import { createPhaserEffectContext } from '../src/phaser/effectContext';
import type { EffectSpec } from '@game/content/schema';
import { layerDepth } from '@game/engine/layers';

// Fake Phaser game object: every chainable setter returns the same object and destroy is a spy.
type FakeObject = {
  setOrigin: ReturnType<typeof vi.fn>;
  setDisplaySize: ReturnType<typeof vi.fn>;
  setDepth: ReturnType<typeof vi.fn>;
  setAlpha: ReturnType<typeof vi.fn>;
  setBlendMode: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
};

function makeFakeObject(): FakeObject {
  const obj = {} as FakeObject;
  obj.setOrigin = vi.fn(() => obj);
  obj.setDisplaySize = vi.fn(() => obj);
  obj.setDepth = vi.fn(() => obj);
  obj.setAlpha = vi.fn(() => obj);
  obj.setBlendMode = vi.fn(() => obj);
  obj.destroy = vi.fn();
  return obj;
}

function makeFakeScene() {
  const created: FakeObject[] = [];
  const track = () => {
    const obj = makeFakeObject();
    created.push(obj);
    return obj;
  };
  const scene = {
    add: {
      image: vi.fn(track),
      sprite: vi.fn(track),
      particles: vi.fn(track),
      rectangle: vi.fn(track),
      circle: vi.fn(track),
      arc: vi.fn(track),
      graphics: vi.fn(track),
    },
    scale: { width: 480, height: 270 },
    cameras: { main: { fadeIn: vi.fn() } },
  };
  return { scene, created };
}

// Texture key stub: returns the id unchanged, so image calls carry the scene:effect-* keys.
const resolveKey = vi.fn((id: string) => id);

// The effects plan depth for the 'effects' layer (layers.ts), not a hand-picked number.
const DEPTH = layerDepth('effects');

function render(spec: EffectSpec) {
  const fake = makeFakeScene();
  const ctx = createPhaserEffectContext(fake.scene as unknown as Phaser.Scene, resolveKey);
  const handle = ctx.createEffect({ ...spec, depth: DEPTH } as EffectSpec & { depth: number });
  return { ...fake, handle };
}

function renderAll(specs: EffectSpec[]) {
  const fake = makeFakeScene();
  const ctx = createPhaserEffectContext(fake.scene as unknown as Phaser.Scene, resolveKey);
  const handles = specs.map((spec) =>
    ctx.createEffect({ ...spec, depth: DEPTH } as EffectSpec & { depth: number }),
  );
  return { ...fake, handles };
}

// Specs copied from the committed bedroom scene: game/src/content/worlds/the-boys-room/scenes/bedroom.yaml
const AMBIENT = { type: 'ambientLight', color: '#fdd58a', alpha: 0.15 } as EffectSpec;
const SHAFT = {
  type: 'moonlightShaft',
  color: '#cfe0f5',
  alpha: 0.18,
  area: { x: 60, y: 30, width: 90, height: 200 },
} as EffectSpec;
const GLOW = {
  type: 'lampGlow',
  color: '#f9a84a',
  alpha: 0.25,
  x: 96,
  y: 130,
  radius: 48,
} as EffectSpec;
const DOOR = {
  type: 'doorLight',
  color: '#fdd58a',
  alpha: 0.5,
  area: { x: 410, y: 162, width: 32, height: 2 },
} as EffectSpec;
const VIGNETTE = { type: 'vignette', color: '#0b0a1e', alpha: 0.45 } as EffectSpec;

const FIVE_EFFECTS = [AMBIENT, SHAFT, GLOW, DOOR, VIGNETTE];

describe('createPhaserEffectContext sprites', () => {
  it('ambientLight: draws one tint sprite covering the scene at the effects depth and destroys it', () => {
    const { scene, created, handle } = render(AMBIENT);

    expect(scene.add.image).toHaveBeenCalledTimes(1);
    expect(scene.add.image).toHaveBeenCalledWith(0, 0, 'scene:effect-ambient-tint');
    expect(created[0].setDisplaySize).toHaveBeenCalledWith(480, 270);
    expect(created[0].setDepth).toHaveBeenCalledWith(DEPTH);
    expect(created[0].setAlpha).toHaveBeenCalledWith(0.15);

    handle.destroy();
    expect(created[0].destroy).toHaveBeenCalledTimes(1);
  });

  it('moonlightShaft: places a blended sprite at the authored area with the effects depth and destroys it', () => {
    const { scene, created, handle } = render(SHAFT);

    expect(scene.add.image).toHaveBeenCalledTimes(1);
    expect(scene.add.image).toHaveBeenCalledWith(60, 30, 'scene:effect-shaft');
    expect(created[0].setDisplaySize).toHaveBeenCalledWith(90, 200);
    expect(created[0].setDepth).toHaveBeenCalledWith(DEPTH);
    expect(created[0].setAlpha).toHaveBeenCalledWith(0.18);
    expect(created[0].setBlendMode).toHaveBeenCalledWith('ADD');

    handle.destroy();
    expect(created[0].destroy).toHaveBeenCalledTimes(1);
  });

  it('doorLight: places a blended sprite at the authored area with the effects depth and destroys it', () => {
    const { scene, created, handle } = render(DOOR);

    expect(scene.add.image).toHaveBeenCalledTimes(1);
    expect(scene.add.image).toHaveBeenCalledWith(410, 162, 'scene:effect-door-light');
    expect(created[0].setDisplaySize).toHaveBeenCalledWith(32, 2);
    expect(created[0].setDepth).toHaveBeenCalledWith(DEPTH);
    expect(created[0].setAlpha).toHaveBeenCalledWith(0.35);
    expect(created[0].setBlendMode).toHaveBeenCalledWith('ADD');

    handle.destroy();
    expect(created[0].destroy).toHaveBeenCalledTimes(1);
  });

  it('lampGlow: places a blended glow sprite at the lamp position sized from the radius and destroys it', () => {
    const { scene, created, handle } = render(GLOW);

    expect(scene.add.image).toHaveBeenCalledTimes(1);
    expect(scene.add.image).toHaveBeenCalledWith(96, 130, 'scene:effect-glow');
    expect(created[0].setDisplaySize).toHaveBeenCalledWith(96, 96);
    expect(created[0].setDepth).toHaveBeenCalledWith(DEPTH);
    expect(created[0].setAlpha).toHaveBeenCalledWith(0.25);
    expect(created[0].setBlendMode).toHaveBeenCalledWith('ADD');

    handle.destroy();
    expect(created[0].destroy).toHaveBeenCalledTimes(1);
  });

  it('vignette: draws one vignette sprite covering the scene at the effects depth and destroys it', () => {
    const { scene, created, handle } = render(VIGNETTE);

    expect(scene.add.image).toHaveBeenCalledTimes(1);
    expect(scene.add.image).toHaveBeenCalledWith(240, 135, 'scene:effect-vignette');
    expect(created[0].setDisplaySize).toHaveBeenCalledWith(480, 270);
    expect(created[0].setDepth).toHaveBeenCalledWith(DEPTH);
    expect(created[0].setAlpha).toHaveBeenCalledWith(0.35);

    handle.destroy();
    expect(created[0].destroy).toHaveBeenCalledTimes(1);
  });

  it('dust: resolves the asset key and creates a particle emitter with that key', () => {
    const { scene, created, handle } = render({
      type: 'dust',
      asset: 'dust',
      count: 12,
      area: { x: 1, y: 2, width: 100, height: 50 },
    } as EffectSpec);

    expect(resolveKey).toHaveBeenCalledWith('dust');
    expect(scene.add.particles).toHaveBeenCalledWith(1, 2, 'dust', expect.any(Object));
    expect(created[0].setDepth).toHaveBeenCalledWith(DEPTH);

    handle.destroy();
    expect(created[0].destroy).toHaveBeenCalledTimes(1);
  });

  it('creates no shape objects for effects', () => {
    const { scene, handles } = renderAll(FIVE_EFFECTS);

    expect(scene.add.rectangle).not.toHaveBeenCalled();
    expect(scene.add.circle).not.toHaveBeenCalled();
    expect(scene.add.arc).not.toHaveBeenCalled();
    expect(scene.add.graphics).not.toHaveBeenCalled();
    expect(scene.add.image.mock.calls.length + scene.add.sprite.mock.calls.length).toBe(5);
    expect(handles).toHaveLength(5);
  });

  it('places and layers each effect sprite from the spec', () => {
    const { scene, created } = renderAll(FIVE_EFFECTS);
    const expected = [
      { x: 0, y: 0, key: 'scene:effect-ambient-tint', w: 480, h: 270, alpha: 0.15 },
      { x: 60, y: 30, key: 'scene:effect-shaft', w: 90, h: 200, alpha: 0.18 },
      { x: 96, y: 130, key: 'scene:effect-glow', w: 96, h: 96, alpha: 0.25 },
      { x: 410, y: 162, key: 'scene:effect-door-light', w: 32, h: 2, alpha: 0.35 },
      { x: 240, y: 135, key: 'scene:effect-vignette', w: 480, h: 270, alpha: 0.35 },
    ];

    expected.forEach((e, i) => {
      expect(scene.add.image.mock.calls[i]).toEqual([e.x, e.y, e.key]);
      expect(created[i].setDisplaySize).toHaveBeenCalledWith(e.w, e.h);
      expect(created[i].setDepth).toHaveBeenCalledWith(DEPTH);
      expect(created[i].setAlpha).toHaveBeenCalledWith(e.alpha);
    });
  });

  it('effectContext adds sprites, never shapes', () => {
    const { scene, created, handles } = renderAll(FIVE_EFFECTS);

    // Shape factories are never called.
    expect(scene.add.rectangle).toHaveBeenCalledTimes(0);
    expect(scene.add.circle).toHaveBeenCalledTimes(0);
    expect(scene.add.arc).toHaveBeenCalledTimes(0);
    expect(scene.add.graphics).toHaveBeenCalledTimes(0);

    // Each of the five effects adds exactly one image with its texture key.
    expect(scene.add.image).toHaveBeenCalledTimes(5);
    expect((scene.add.image.mock.calls as unknown[][]).map((c) => c[2])).toEqual([
      'scene:effect-ambient-tint',
      'scene:effect-shaft',
      'scene:effect-glow',
      'scene:effect-door-light',
      'scene:effect-vignette',
    ]);

    // Display sizes equal the spec (or the scene size for full-screen effects).
    expect(created.map((o) => o.setDisplaySize.mock.calls[0])).toEqual([
      [480, 270],
      [90, 200],
      [96, 96],
      [32, 2],
      [480, 270],
    ]);

    // Each effect image is placed on the effects layer depth.
    for (const o of created) {
      expect(o.setDepth).toHaveBeenCalledWith(DEPTH);
    }
    expect(handles).toHaveLength(5);
  });
});
