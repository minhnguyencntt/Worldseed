import Phaser from 'phaser';
import type { EffectSpec } from '@game/content/schema';
import type { EffectHandle, EffectRenderContext } from '@game/engine/renderContext';
import { OVERLAY_DEPTH_MIN } from '../layout/roomDepth';

export type ResolveKey = (id: string) => string;

/** Effects stay translucent so object and boy pixels remain readable underneath. */
export const EFFECT_MAX_ALPHA = 0.35;

function effectAlpha(alpha: number | undefined): number {
  return Math.min(alpha ?? EFFECT_MAX_ALPHA, EFFECT_MAX_ALPHA);
}

function effectDepth(depth: number): number {
  // Effects sit above every base-y object and the boy (OVERLAY_DEPTH_MIN).
  return Math.max(depth, OVERLAY_DEPTH_MIN);
}

// Phaser-backed implementation of the engine's EffectRenderContext.
export function createPhaserEffectContext(
  scene: Phaser.Scene,
  resolveKey: ResolveKey,
): EffectRenderContext {
  return {
    createEffect(spec: EffectSpec & { depth: number }): EffectHandle {
      const depth = effectDepth(spec.depth);
      switch (spec.type) {
        case 'dust': {
          const { area } = spec;
          const emitter = scene.add
            .particles(area.x, area.y, resolveKey(spec.asset), {
              quantity: 1,
              frequency: 250,
              maxParticles: spec.count,
              lifespan: 6000,
              speed: { min: -4, max: 4 },
              // Random points inside the authored area, relative to the emitter origin at (area.x, area.y).
              emitZone: {
                type: 'random' as const,
                source: {
                  getRandomPoint: (point: { x: number; y: number }) => {
                    point.x = Math.random() * area.width;
                    point.y = Math.random() * area.height;
                  },
                },
              },
            })
            .setDepth(depth)
            .setAlpha(effectAlpha(undefined));
          return { destroy: () => emitter.destroy() };
        }
        case 'ambientLight': {
          const img = scene.add
            .image(0, 0, resolveKey('scene:effect-ambient-tint'))
            .setOrigin(0)
            .setDisplaySize(scene.scale.width, scene.scale.height)
            .setDepth(depth)
            .setAlpha(effectAlpha(spec.alpha));
          return { destroy: () => img.destroy() };
        }
        case 'moonlightShaft': {
          const { area } = spec;
          const img = scene.add
            .image(area.x, area.y, resolveKey('scene:effect-shaft'))
            .setOrigin(0)
            .setDisplaySize(area.width, area.height)
            .setDepth(depth)
            .setAlpha(effectAlpha(spec.alpha))
            .setBlendMode('ADD');
          return { destroy: () => img.destroy() };
        }
        case 'doorLight': {
          const { area } = spec;
          const img = scene.add
            .image(area.x, area.y, resolveKey('scene:effect-door-light'))
            .setOrigin(0)
            .setDisplaySize(area.width, area.height)
            .setDepth(depth)
            .setAlpha(effectAlpha(spec.alpha))
            .setBlendMode('ADD');
          return { destroy: () => img.destroy() };
        }
        case 'lampGlow': {
          const size = spec.radius * 2;
          const img = scene.add
            .image(spec.x, spec.y, resolveKey('scene:effect-glow'))
            .setOrigin(0.5, 0.5)
            .setDisplaySize(size, size)
            .setDepth(depth)
            .setAlpha(effectAlpha(spec.alpha))
            .setBlendMode('ADD');
          return { destroy: () => img.destroy() };
        }
        case 'vignette': {
          const w = scene.scale.width;
          const h = scene.scale.height;
          const img = scene.add
            .image(w / 2, h / 2, resolveKey('scene:effect-vignette'))
            .setOrigin(0.5, 0.5)
            .setDisplaySize(w, h)
            .setDepth(depth)
            .setAlpha(effectAlpha(spec.alpha));
          return { destroy: () => img.destroy() };
        }
        case 'transition':
          // Transitions are played through playTransition, not rendered as persistent objects.
          return { destroy: () => {} };
      }
    },
    playTransition(durationMs: number): void {
      scene.cameras.main.fadeIn(durationMs);
    },
  };
}
