import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { parseWorldContent, type WorldSpec } from '../src/content/schema';

// node:fs is mocked so the committed world.yaml text is served from the mock.
// The real committed file is read once, inside the factory, via vi.importActual.
vi.mock('node:fs', async () => {
  const actual = await vi.importActual<typeof import('node:fs')>('node:fs');
  const text = actual.readFileSync(
    new URL('../src/content/worlds/the-boys-room/world.yaml', import.meta.url),
    'utf8',
  );
  return { ...actual, readFileSync: vi.fn(() => text) };
});

// Literal copy of the eight PALETTE_RAMPS arrays from game/frontend/src/lib/palette.ts.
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

// Reads the committed file through the mocked node:fs and validates it.
function parseCommittedWorld() {
  const text = readFileSync(
    new URL('../src/content/worlds/the-boys-room/world.yaml', import.meta.url),
    'utf8',
  );
  return parseWorldContent('world', parse(text) as unknown);
}

// Resolves a role to its hex value: ramp[step - 1] of the named ramp.
function resolveRole(world: WorldSpec, role: keyof WorldSpec['visual']['palette']['roles']): string {
  const { ramp, step } = world.visual.palette.roles[role];
  return world.visual.palette.ramps[ramp][step - 1];
}

describe("Boy's Room world.yaml visual profile", () => {
  it('parses ok with a typed visual block', () => {
    const result = parseCommittedWorld();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const world = result.data as WorldSpec;
    expect(world.visual.rendering).toBe('pixel');
    expect(world.visual.frames.variant).toBe('panel');
  });

  it('ramps equal PALETTE_RAMPS', () => {
    const result = parseCommittedWorld();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const world = result.data as WorldSpec;
    expect(world.visual.palette.ramps).toEqual(RAMPS);
  });

  it('roles resolve to current hex values', () => {
    const result = parseCommittedWorld();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const world = result.data as WorldSpec;
    expect(resolveRole(world, 'surface')).toBe('#0b0a1e');
    expect(resolveRole(world, 'surfaceRaised')).toBe('#15133a');
    expect(resolveRole(world, 'text')).toBe('#efe3c0');
    expect(resolveRole(world, 'textMuted')).toBe('#bba580');
    expect(resolveRole(world, 'accent')).toBe('#ecc84a');
    expect(resolveRole(world, 'accentText')).toBe('#2a160d');
    expect(resolveRole(world, 'danger')).toBe('#ee7a2a');
    expect(resolveRole(world, 'focus')).toBe('#cfa22c');
  });

  it('colour total is 48 and fonts come from the allowed list', () => {
    const result = parseCommittedWorld();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const world = result.data as WorldSpec;
    const total = Object.values(world.visual.palette.ramps).reduce((sum, c) => sum + c.length, 0);
    expect(total).toBe(48);
    expect(world.visual.typography).toEqual({ display: 'press-start-2p', body: 'vt323' });
  });
});
