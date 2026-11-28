import { describe, it, expect } from 'vitest';
import { scene } from '../src/runtime/content';
import { PALETTE } from '../src/lib/palette';
import { LIGHT_EFFECT_SOURCES, EFFECT_SIZES } from '../src/art/lightEffects';
import { LIGHT_ALPHA_STEPS } from '../src/art/lightShapes';

type EffectLike = {
  type: string;
  color?: string;
  area?: { x: number; y: number; width: number; height: number };
  radius?: number;
};

const effects = (scene as unknown as { effects: EffectLike[] }).effects;

const effectOfType = (type: string): EffectLike => {
  const found = effects.find((e) => e.type === type);
  if (!found) throw new Error(`bedroom scene has no ${type} effect`);
  return found;
};

describe('bedroom lighting content', () => {
  it('declares moonlightShaft, lampGlow, doorLight, vignette, dust, ambientLight effects on the bedroom scene', () => {
    // Given the bedroom scene loaded from the bundled content
    // When its effect types are collected
    const types = effects.map((e) => e.type);
    // Then every lighting effect type named in the spec is present
    expect(types).toEqual(
      expect.arrayContaining(['moonlightShaft', 'lampGlow', 'doorLight', 'vignette', 'dust', 'ambientLight']),
    );
  });

  it('uses only palette colours for every effect that declares a colour', () => {
    // Given the bedroom scene effects
    // When each effect with a colour is checked against the shared palette
    const coloured = effects.filter((e) => typeof e.color === 'string');
    // Then the scene has coloured effects and each colour is in PALETTE
    expect(coloured.length).toBeGreaterThan(0);
    for (const effect of coloured) {
      expect(PALETTE).toContain(effect.color);
    }
  });

  it('sizes the light effect textures from the bedroom effect spec', () => {
    // Given the bedroom effect spec (moonlightShaft area, lampGlow radius, doorLight area)
    // When EFFECT_SIZES is read
    // Then shaft and door-light match their area and glow is the spec's diameter (2 × radius)
    const shaft = effectOfType('moonlightShaft').area!;
    const door = effectOfType('doorLight').area!;
    const lamp = effectOfType('lampGlow').radius!;

    expect(EFFECT_SIZES.shaft).toEqual({ width: shaft.width, height: shaft.height });
    expect(EFFECT_SIZES.doorLight).toEqual({ width: door.width, height: door.height });
    expect(EFFECT_SIZES.glow).toEqual({ width: lamp * 2, height: lamp * 2 });
  });

  it('keeps glow and shaft alpha at most 127 (LIGHT_ALPHA_STEPS max)', () => {
    // Given the glow and shaft light effect sources
    // When every alpha value of their grids is collected
    // Then the maximum is at most 127 and does not exceed the top LIGHT_ALPHA_STEPS step
    const maxStep = Math.max(...LIGHT_ALPHA_STEPS);
    expect(maxStep).toBeLessThanOrEqual(127);
    for (const id of ['scene:effect-glow', 'scene:effect-shaft']) {
      const source = LIGHT_EFFECT_SOURCES.find((s) => s.id === id);
      expect(source, id).toBeDefined();
      const values = source!.alphaTexture!.alpha.alpha.flat();
      expect(Math.max(...values), id).toBeLessThanOrEqual(127);
    }
  });
});
