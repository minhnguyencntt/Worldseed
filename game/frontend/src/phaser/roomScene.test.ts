// UNIT-1065 (REQ-518): the bedroom scene uses room/background and manifest ids only. Phaser is mocked.
import { describe, it, expect, vi } from 'vitest';

vi.mock('phaser', () => ({
  default: { AUTO: 0, Scale: { FIT: 3, CENTER_BOTH: 1 } },
  Scene: class {},
}));

const captured = vi.hoisted(() => ({ spec: null as unknown, content: null as unknown }));

vi.mock('./effectContext', () => ({
  createPhaserEffectContext: vi.fn(() => ({ createEffect: vi.fn() })),
}));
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

import { createSceneBuild } from './buildScene';
import { buildGameConfig } from './config';
import { planPreload } from '@game/engine/planPreload';
import { scene, sceneSpec, manifest } from '../runtime/content';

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
