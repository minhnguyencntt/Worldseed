import { describe, it, expect } from 'vitest';
import { parseManifest } from '../src/assets/manifest';

// Builds an in-memory manifest with one spritesheet asset and one animation.
// No files, no mocks: the test runs the real parseManifest.
const manifestWith = (anim: { id: string; frames: number[] }) => ({
  version: 1,
  assets: [
    {
      id: 'character:boy-sheet',
      path: 'characters/boy-sheet.png',
      type: 'spritesheet',
      dimensions: { width: 64, height: 16 },
      frames: { frameWidth: 16, frameHeight: 16, frameCount: 4 },
      animations: {
        [anim.id]: { frames: anim.frames, frameRate: 8 },
      },
    },
  ],
});

describe('animation frame lists', () => {
  it('repeats a frame index', () => {
    const result = parseManifest(manifestWith({ id: 'idle', frames: [0, 1, 1] }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(
      result.errors.some((i) => i.path.includes('idle') && i.message.includes('repeats')),
    ).toBe(true);
    expect(result.errors.some((i) => i.message.includes('repeats frame 1'))).toBe(true);
  });

  it('accepts distinct frames', () => {
    const result = parseManifest(manifestWith({ id: 'idle', frames: [0, 1, 2, 3] }));
    const repeatIssues = result.ok
      ? []
      : result.errors.filter((i) => i.message.includes('repeats'));
    expect(repeatIssues).toHaveLength(0);
    expect(result.ok).toBe(true);
  });
});
