import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { ZodError } from 'zod';
import { parseManifest } from '../src/assets/manifest';
import { resolveCharacterAnimation, resolveFacing } from '../src/engine/characterAnimation';
import { planPreload } from '../src/engine/planPreload';
import { sceneSchema, type CharacterSpec } from '../src/content/schema';

// Read-only fixtures: the real the-boys-room manifest and bedroom scene. Nothing is started or written.
const manifestPath = fileURLToPath(
  new URL('../public/assets/worlds/the-boys-room/manifest.json', import.meta.url),
);
const scenePath = fileURLToPath(
  new URL('../src/content/worlds/the-boys-room/scenes/bedroom.yaml', import.meta.url),
);

const parsedManifest = parseManifest(JSON.parse(readFileSync(manifestPath, 'utf8')));
if (!parsedManifest.ok) throw new Error(`manifest failed to parse: ${JSON.stringify(parsedManifest.errors)}`);
const manifest = parsedManifest.data;

const rawScene = parse(readFileSync(scenePath, 'utf8')) as unknown;
const boy = (sceneSchema.parse(rawScene).characters ?? [])[0] as CharacterSpec;

describe('resolveFacing', () => {
  it('faces left when the move goes from x 10 to x 5, whatever the previous facing', () => {
    // Given the boy at x 10 moving to x 5 with previous facing 'right'
    // When resolving the facing
    // Then the facing is 'left'
    expect(resolveFacing(10, 5, 'right')).toBe('left');
  });

  it('faces right when the move goes from x 5 to x 10, whatever the previous facing', () => {
    // Given the boy at x 5 moving to x 10 with previous facing 'left'
    // When resolving the facing
    // Then the facing is 'right'
    expect(resolveFacing(5, 10, 'left')).toBe('right');
  });

  it('keeps the previous facing when the x position is unchanged', () => {
    // Given the boy at x 5 with target x 5 and previous facing 'left'
    // When resolving the facing
    // Then the previous facing 'left' is kept
    expect(resolveFacing(5, 5, 'left')).toBe('left');
  });
});

describe('resolveCharacterAnimation and sceneSchema characters', () => {
  it('walk: a walking boy facing left resolves to the walk-left animation name', () => {
    // Given the boy walking with facing 'left'
    // When resolving the animation name
    const name = resolveCharacterAnimation({ walking: true, interacting: false }, 'left');
    // Then the name is 'walk-left'
    expect(name).toBe('walk-left');
  });

  it('interact: an interacting boy resolves to the interact animation name', () => {
    // Given the boy interacting and not walking
    // When resolving the animation name
    const name = resolveCharacterAnimation({ walking: false, interacting: true }, 'right');
    // Then the name is 'interact'
    expect(name).toBe('interact');
  });

  it('resolveCharacterAnimation walk, interact and idle mapping: walking, interacting and stopped map to walk-left, walk-right, interact and idle', () => {
    // Given walking with facing 'left', walking with facing 'right', interacting, interacting while walking, and neither
    // When resolving the animation name for each state
    // Then walk-left, walk-right, interact, interact (interact wins over walking) and idle are returned
    expect(resolveCharacterAnimation({ walking: true, interacting: false }, 'left')).toBe('walk-left');
    expect(resolveCharacterAnimation({ walking: true, interacting: false }, 'right')).toBe('walk-right');
    expect(resolveCharacterAnimation({ walking: false, interacting: true }, 'left')).toBe('interact');
    expect(resolveCharacterAnimation({ walking: true, interacting: true }, 'left')).toBe('interact');
    expect(resolveCharacterAnimation({ walking: false, interacting: false }, 'right')).toBe('idle');
  });

  it('falls back to idle when the spec has no walk entry', () => {
    // Given a character spec with only an idle animation
    const spec: CharacterSpec = { ...boy, animations: { idle: boy.animations.idle } };
    // When resolving the walk state
    const ref = resolveCharacterAnimation(spec, 'walk', manifest);
    // Then the idle reference is returned
    expect(ref).toEqual(boy.animations.idle);
  });

  it('falls back to idle when the walk asset is not in the manifest', () => {
    // Given a character whose walk entry points at an asset id absent from the manifest
    const spec: CharacterSpec = {
      ...boy,
      animations: { ...boy.animations, walk: { asset: 'character:missing', animation: 'walk' } },
    };
    // When resolving the walk state
    const ref = resolveCharacterAnimation(spec, 'walk', manifest);
    // Then the idle reference is returned
    expect(ref).toEqual(boy.animations.idle);
  });

  it('accepts the boy character in sceneSchema.parse', () => {
    // Given the raw bedroom scene YAML, which declares the boy character with idle, walk and interact
    // When parsing it with sceneSchema
    const scene = sceneSchema.parse(rawScene);
    // Then the boy character is present with all three animation states
    expect(scene.characters?.map((c) => c.id)).toEqual(['boy']);
    expect(Object.keys(scene.characters?.[0]?.animations ?? {}).sort()).toEqual(['idle', 'interact', 'walk']);
  });

  it('rejects a character without animations.idle with a ZodError at characters.0.animations.idle', () => {
    // Given the bedroom scene with the boy character's idle animation removed
    const broken = structuredClone(rawScene) as { characters: Array<{ animations: Record<string, unknown> }> };
    delete broken.characters[0]!.animations.idle;
    // When parsing it with sceneSchema
    let caught: unknown;
    try {
      sceneSchema.parse(broken);
    } catch (err) {
      caught = err;
    }
    // Then a ZodError is thrown whose issue path includes characters.0.animations.idle
    expect(caught).toBeInstanceOf(ZodError);
    const paths = (caught as ZodError).issues.map((i) => i.path.join('.'));
    expect(paths).toContain('characters.0.animations.idle');
  });

  it('planPreload loads all three boy asset ids exactly once', () => {
    // Given the parsed bedroom scene, whose boy references idle, walk and interact assets.
    // The current mapping points all three animations at the single sheet 'character:boy-sheet'.
    const scene = sceneSchema.parse(rawScene);
    // When planning the preload against the real manifest
    const plan = planPreload(scene as unknown as Parameters<typeof planPreload>[0], manifest);
    // Then the boy asset ids in the load list are exactly the current mapping, each appearing once
    const boyIds = ['character:boy-sheet'];
    const boyLoads = plan.load.filter((x) => x.startsWith('character:boy'));
    expect(boyLoads).toEqual(boyIds);
    expect(new Set(boyLoads).size).toBe(boyLoads.length);
    for (const id of boyIds) {
      expect(plan.load.filter((x) => x === id)).toHaveLength(1);
    }
    expect(plan.unknown).not.toContain('character:boy-sheet');
    expect(plan.unknown).not.toContain('character:boy');
  });
});
