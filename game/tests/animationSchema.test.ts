import { describe, it, expect } from 'vitest';
import { assetSchema } from '../src/assets/manifest/schema';

// Minimal spritesheet asset whose frames spec defines 12 cells (12 x 16px across a 192px sheet).
// Pure in-memory input: no I/O, no mocks.
function spritesheetWith(animations: Record<string, unknown>): Record<string, unknown> {
  return {
    id: 'character:boy',
    path: 'characters/boy-sheet.png',
    type: 'spritesheet',
    dimensions: { width: 192, height: 16 },
    frames: { frameWidth: 16, frameHeight: 16, frameCount: 12 },
    animations,
  };
}

describe('animationSchema frame lists', () => {
  it('rejects a repeated frame index with the animation id in the issue path', () => {
    // Given a spritesheet whose walk-left clip repeats frame 6
    const input = spritesheetWith({ 'walk-left': [6, 7, 6, 9] });
    // When the asset is parsed
    const result = assetSchema.safeParse(input);
    // Then parsing fails with exactly one issue naming walk-left and calling it a duplicate
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues).toHaveLength(1);
    expect(result.error.issues[0].path).toContain('walk-left');
    expect(result.error.issues[0].message).toContain('duplicate');
  });

  it('rejects an index outside frameCount with the animation id in the issue path', () => {
    // Given a 12-cell spritesheet whose idle clip uses index 12 (one past the last cell)
    const input = spritesheetWith({ idle: [0, 12] });
    // When the asset is parsed
    const result = assetSchema.safeParse(input);
    // Then parsing fails with an issue naming idle and saying the index is outside the range
    expect(result.success).toBe(false);
    if (result.success) return;
    const issue = result.error.issues.find(
      (i) => i.path.includes('idle') && i.message.includes('outside'),
    );
    expect(issue).toBeDefined();
  });

  it('accepts valid frame lists with no issues', () => {
    // Given a 12-cell spritesheet with in-range, non-repeating idle and interact clips
    const input = spritesheetWith({ idle: [0, 1], interact: [10, 11] });
    // When the asset is parsed
    const result = assetSchema.safeParse(input);
    // Then parsing succeeds and no issues are reported
    expect(result.success).toBe(true);
    if (!result.success) {
      expect(result.error.issues).toEqual([]);
    }
  });
});
