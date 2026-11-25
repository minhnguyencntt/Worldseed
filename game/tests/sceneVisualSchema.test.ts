import { describe, it, expect } from 'vitest';
import { parseWorldContent } from '../src/content/schema';

function baseScene(): Record<string, unknown> {
  return { id: 'bedroom', title: 'Bedroom', dialogue: [], objects: [] };
}

function sceneWithVisual(ambience: unknown[]): Record<string, unknown> {
  return { ...baseScene(), visual: { ambience } };
}

describe('sceneSchema visual override', () => {
  it('returns fresh objects from the helpers on each call', () => {
    const first = baseScene();
    const second = baseScene();
    expect(first).not.toBe(second);
    expect(first).toEqual(second);

    const withVisualA = sceneWithVisual([{ type: 'vignette', color: '#000000', alpha: 0.6 }]);
    const withVisualB = sceneWithVisual([{ type: 'vignette', color: '#000000', alpha: 0.6 }]);
    expect(withVisualA).not.toBe(withVisualB);
    expect((withVisualA as { visual: object }).visual).not.toBe(
      (withVisualB as { visual: object }).visual,
    );
  });

  it('accepts a scene with valid ambience', () => {
    const result = parseWorldContent(
      'scene',
      sceneWithVisual([{ type: 'ambientLight', color: '#1b2b4a', alpha: 0.3 }]),
    );
    expect(result).toMatchObject({ ok: true, data: { visual: { ambience: [{ type: 'ambientLight' }] } } });
    if (result.ok) {
      const data = result.data as { visual: { ambience: unknown[] } };
      expect(data.visual.ambience).toHaveLength(1);
    }
  });

  it('accepts a scene without visual', () => {
    const result = parseWorldContent('scene', baseScene());
    expect(result.ok).toBe(true);
    if (result.ok) expect((result.data as { visual?: unknown }).visual).toBeUndefined();
  });

  it('rejects an unknown ambience effect type', () => {
    const result = parseWorldContent('scene', sceneWithVisual([{ type: 'unknownEffect' }]));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e) => e.path.startsWith('visual.ambience.0'))).toBe(true);
    }
  });
});
