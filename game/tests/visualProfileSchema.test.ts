import { describe, it, expect } from 'vitest';
import { parseWorldContent, type WorldSpec } from '../src/content/schema';

// Boy's Room palette, copied as literal data from game/frontend/src/lib/palette.ts.
const RAMPS: Record<string, string[]> = {
  indigo: ['#0b0a1e', '#15133a', '#221f57', '#34307a', '#4d49a0', '#7571c4'],
  plum: ['#1f0f24', '#38183f', '#56235e', '#79347f', '#a0529f', '#c985c2'],
  moon: ['#1b2b4a', '#2a4470', '#3f629a', '#6288c2', '#95b4de', '#cfe0f5'],
  hoodie: ['#0f2a5c', '#173f8a', '#2159b8', '#3a7de0', '#69a3f0', '#a6caf8'],
  wood: ['#2a160d', '#472613', '#6b3b1d', '#8f5528', '#b97a3d', '#dba468'],
  brass: ['#4a3410', '#735217', '#a37a1f', '#cfa22c', '#ecc84a', '#fbe888'],
  parchment: ['#6b5a45', '#957f60', '#bba580', '#d9c79f', '#efe3c0', '#fbf4df'],
  lamp: ['#5c1f0a', '#8f3410', '#c4511a', '#ee7a2a', '#f9a84a', '#fdd58a'],
};

// Returns a fresh copy on every call so each test can mutate its own world.
function validWorld(): Record<string, unknown> {
  return {
    id: 'the-boys-room',
    title: "The Boy's Room",
    startScene: 'bedroom',
    scenes: ['bedroom'],
    characters: [{ id: 'boy', name: 'The Boy' }],
    flags: ['secret_door_open'],
    visual: {
      tags: { genre: 'dark fantasy', setting: 'bedroom', period: 'modern', mood: 'quiet' },
      palette: {
        ramps: JSON.parse(JSON.stringify(RAMPS)),
        roles: {
          surface: { ramp: 'indigo', step: 1 },
          surfaceRaised: { ramp: 'indigo', step: 2 },
          text: { ramp: 'parchment', step: 5 },
          textMuted: { ramp: 'parchment', step: 3 },
          accent: { ramp: 'brass', step: 5 },
          accentText: { ramp: 'indigo', step: 1 },
          danger: { ramp: 'lamp', step: 4 },
          focus: { ramp: 'brass', step: 6 },
        },
      },
      typography: { display: 'press-start-2p', body: 'vt323' },
      frames: { variant: 'panel' },
      rendering: 'pixel',
      ambience: [{ type: 'vignette', color: '#000000', alpha: 0.4 }],
    },
  };
}

// Deep-clones the valid world, applies one mutation to its visual block, and returns it.
function withVisual(mutate: (v: any) => void): Record<string, unknown> {
  const world = validWorld();
  mutate((world as any).visual);
  return world;
}

describe('worldSchema visual profile', () => {
  it('validWorld parses ok and every call returns an independent copy', () => {
    expect(parseWorldContent('world', validWorld()).ok).toBe(true);
    const a = validWorld();
    const b = validWorld();
    expect(a).not.toBe(b);
    expect((a as any).visual).not.toBe((b as any).visual);
    (a as any).visual.palette.ramps.brass[0] = '#ffffff';
    expect((b as any).visual.palette.ramps.brass[0]).toBe('#4a3410');
  });

  it('accepts a valid world with a visual block', () => {
    const result = parseWorldContent('world', validWorld());
    expect(result).toMatchObject({ ok: true, data: { visual: { palette: { roles: { accent: { ramp: 'brass', step: 5 } } } } } });
    if (result.ok) {
      const visual = (result.data as WorldSpec).visual;
      expect(visual.palette.roles.accent).toEqual({ ramp: 'brass', step: 5 });
      expect(visual.typography.display).toBe('press-start-2p');
    }
  });

  it('rejects a palette with more than 48 colours at visual.palette.ramps', () => {
    const result = parseWorldContent('world', withVisual((v) => {
      v.palette.ramps.extra1 = ['#000001', '#000002', '#000003', '#000004', '#000005', '#000006'];
      v.palette.ramps.extra2 = ['#000011', '#000012', '#000013', '#000014', '#000015', '#000016'];
    }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.some((e) => e.path === 'visual.palette.ramps')).toBe(true);
  });

  it('rejects a malformed hex colour at visual.palette.ramps.brass.3', () => {
    const result = parseWorldContent('world', withVisual((v) => { v.palette.ramps.brass[3] = '#ecc84'; }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.some((e) => e.path === 'visual.palette.ramps.brass.3')).toBe(true);
  });

  it('rejects an unknown font at visual.typography.display', () => {
    const result = parseWorldContent('world', withVisual((v) => { v.typography.display = 'comic-sans'; }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.some((e) => e.path === 'visual.typography.display')).toBe(true);
  });

  it('rejects a role pointing at a missing ramp at visual.palette.roles.accent', () => {
    const result = parseWorldContent('world', withVisual((v) => { v.palette.roles.accent.ramp = 'neon'; }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.some((e) => e.path === 'visual.palette.roles.accent')).toBe(true);
  });

  it('rejects a role step outside 1-6 at visual.palette.roles.accent', () => {
    const result = parseWorldContent('world', withVisual((v) => { v.palette.roles.accent.step = 7; }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.some((e) => e.path === 'visual.palette.roles.accent')).toBe(true);
  });

  it('rejects a ramp with five colours at a path starting visual.palette.ramps.brass', () => {
    const result = parseWorldContent('world', withVisual((v) => { v.palette.ramps.brass = RAMPS.brass.slice(0, 5); }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.some((e) => e.path.startsWith('visual.palette.ramps.brass'))).toBe(true);
  });

  it('rejects a palette missing a ramp at visual.palette.ramps', () => {
    const result = parseWorldContent('world', withVisual((v) => { delete v.palette.ramps.lamp; }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.some((e) => e.path === 'visual.palette.ramps')).toBe(true);
  });

  it('rejects an unknown frame variant at visual.frames.variant', () => {
    const result = parseWorldContent('world', withVisual((v) => { v.frames.variant = 'ribbon'; }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.some((e) => e.path === 'visual.frames.variant')).toBe(true);
  });

  it('rejects a non-pixel rendering mode at visual.rendering', () => {
    const result = parseWorldContent('world', withVisual((v) => { v.rendering = 'anime'; }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.some((e) => e.path === 'visual.rendering')).toBe(true);
  });

  it('rejects a world without a visual block at visual', () => {
    const world = validWorld();
    delete world.visual;
    const result = parseWorldContent('world', world);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.some((e) => e.path === 'visual')).toBe(true);
  });

  it('rejects a missing tag at visual.tags.mood', () => {
    const result = parseWorldContent('world', withVisual((v) => { delete v.tags.mood; }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.some((e) => e.path === 'visual.tags.mood')).toBe(true);
  });
});
