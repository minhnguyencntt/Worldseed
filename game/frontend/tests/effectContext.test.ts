import { describe, it, expect, vi } from 'vitest';
import type Phaser from 'phaser';
import { createPhaserEffectContext } from '../src/phaser/effectContext';
import type { EffectSpec } from '@game/content/schema';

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

const DEPTH = 400;
const resolveKey = vi.fn((id: string) => `${id}-key`);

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

const AMBIENT = { type: 'ambientLight', color: '#112233', alpha: 0.25 } as EffectSpec;
const SHAFT = {
  type: 'moonlightShaft',
  color: '#aabbcc',
  alpha: 0.5,
  area: { x: 10, y: 20, width: 30, height: 40 },
} as EffectSpec;
const DOOR = {
  type: 'doorLight',
  color: '#ffeeaa',
  alpha: 0.4,
  area: { x: 5, y: 6, width: 70, height: 80 },
} as EffectSpec;
const GLOW = {
  type: 'lampGlow',
  color: '#ffcc66',
  alpha: 0.3,
  x: 100,
  y: 50,
  radius: 24,
} as EffectSpec;
const VIGNETTE = { type: 'vignette', color: '#000000', alpha: 0.9 } as EffectSpec;

describe('createPhaserEffectContext sprites', () => {
  it('ambientLight: draws one tint sprite covering the scene at depth 400 and destroys it', () => {
    const { scene, created, handle } = render(AMBIENT);

    expect(scene.add.image).toHaveBeenCalledTimes(1);
    expect(scene.add.image).toHaveBeenCalledWith(0, 0, 'scene:effect-ambient-tint-key');
    expect(created[0].setDisplaySize).toHaveBeenCalledWith(480, 270);
    expect(created[0].setDepth).toHaveBeenCalledWith(DEPTH);
    expect(created[0].setAlpha).toHaveBeenCalledWith(0.25);

    handle.destroy();
    expect(created[0].destroy).toHaveBeenCalledTimes(1);
  });

  it('moonlightShaft: places a blended sprite at the authored area with depth 400 and destroys it', () => {
    const { scene, created, handle } = render(SHAFT);

    expect(scene.add.image).toHaveBeenCalledTimes(1);
    expect(scene.add.image).toHaveBeenCalledWith(10, 20, 'scene:effect-shaft-key');
    expect(created[0].setDisplaySize).toHaveBeenCalledWith(30, 40);
    expect(created[0].setDepth).toHaveBeenCalledWith(DEPTH);
    expect(created[0].setAlpha).toHaveBeenCalledWith(0.5);
    expect(created[0].setBlendMode).toHaveBeenCalledWith('ADD');

    handle.destroy();
    expect(created[0].destroy).toHaveBeenCalledTimes(1);
  });

  it('doorLight: places a blended sprite at the authored area with depth 400 and destroys it', () => {
    const { scene, created, handle } = render(DOOR);

    expect(scene.add.image).toHaveBeenCalledTimes(1);
    expect(scene.add.image).toHaveBeenCalledWith(5, 6, 'scene:effect-door-light-key');
    expect(created[0].setDisplaySize).toHaveBeenCalledWith(70, 80);
    expect(created[0].setDepth).toHaveBeenCalledWith(DEPTH);
    expect(created[0].setAlpha).toHaveBeenCalledWith(0.4);
    expect(created[0].setBlendMode).toHaveBeenCalledWith('ADD');

    handle.destroy();
    expect(created[0].destroy).toHaveBeenCalledTimes(1);
  });

  it('lampGlow: places a blended glow sprite at the lamp position sized from the radius and destroys it', () => {
    const { scene, created, handle } = render(GLOW);

    expect(scene.add.image).toHaveBeenCalledTimes(1);
    expect(scene.add.image).toHaveBeenCalledWith(100, 50, 'scene:effect-glow-key');
    expect(created[0].setDisplaySize).toHaveBeenCalledWith(48, 48);
    expect(created[0].setDepth).toHaveBeenCalledWith(DEPTH);
    expect(created[0].setAlpha).toHaveBeenCalledWith(0.3);
    expect(created[0].setBlendMode).toHaveBeenCalledWith('ADD');

    handle.destroy();
    expect(created[0].destroy).toHaveBeenCalledTimes(1);
  });

  it('vignette: draws one vignette sprite covering the scene at depth 400 and destroys it', () => {
    const { scene, created, handle } = render(VIGNETTE);

    expect(scene.add.image).toHaveBeenCalledTimes(1);
    expect(scene.add.image).toHaveBeenCalledWith(240, 135, 'scene:effect-vignette-key');
    expect(created[0].setDisplaySize).toHaveBeenCalledWith(480, 270);
    expect(created[0].setDepth).toHaveBeenCalledWith(DEPTH);
    expect(created[0].setAlpha).toHaveBeenCalledWith(0.9);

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
    expect(scene.add.particles).toHaveBeenCalledWith(1, 2, 'dust-key', expect.any(Object));
    expect(created[0].setDepth).toHaveBeenCalledWith(DEPTH);

    handle.destroy();
    expect(created[0].destroy).toHaveBeenCalledTimes(1);
  });

  it('creates no shape objects for effects', () => {
    const { scene, handles } = renderAll([AMBIENT, SHAFT, DOOR, GLOW, VIGNETTE]);

    expect(scene.add.rectangle).not.toHaveBeenCalled();
    expect(scene.add.circle).not.toHaveBeenCalled();
    expect(scene.add.arc).not.toHaveBeenCalled();
    expect(scene.add.graphics).not.toHaveBeenCalled();
    expect(scene.add.image.mock.calls.length + scene.add.sprite.mock.calls.length).toBe(5);
    expect(handles).toHaveLength(5);
  });

  it('places and layers each effect sprite from the spec', () => {
    const { scene, created } = renderAll([AMBIENT, SHAFT, DOOR, GLOW, VIGNETTE]);
    const expected = [
      { x: 0, y: 0, key: 'scene:effect-ambient-tint-key', w: 480, h: 270, alpha: 0.25 },
      { x: 10, y: 20, key: 'scene:effect-shaft-key', w: 30, h: 40, alpha: 0.5 },
      { x: 5, y: 6, key: 'scene:effect-door-light-key', w: 70, h: 80, alpha: 0.4 },
      { x: 100, y: 50, key: 'scene:effect-glow-key', w: 48, h: 48, alpha: 0.3 },
      { x: 240, y: 135, key: 'scene:effect-vignette-key', w: 480, h: 270, alpha: 0.9 },
    ];

    expected.forEach((e, i) => {
      expect(scene.add.image.mock.calls[i]).toEqual([e.x, e.y, e.key]);
      expect(created[i].setDisplaySize).toHaveBeenCalledWith(e.w, e.h);
      expect(created[i].setDepth).toHaveBeenCalledWith(DEPTH);
      expect(created[i].setAlpha).toHaveBeenCalledWith(e.alpha);
    });
  });
});
