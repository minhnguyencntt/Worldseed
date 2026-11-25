import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadWorld } from '../src/content/loader';

// Every world in these tests lives in an os temp directory; nothing touches the repo content tree.
const createdDirs: string[] = [];

function makeWorldDir(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'worldseed-loader-'));
  createdDirs.push(dir);
  for (const [relPath, contents] of Object.entries(files)) {
    const abs = path.join(dir, relPath);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, contents);
  }
  return dir;
}

// Minimal scene that satisfies the scene schema (id, title, dialogue, objects).
function sceneFixture(id: string): string {
  return [`id: ${id}`, `title: ${id.toUpperCase()}`, 'dialogue: []', 'objects: []', ''].join('\n');
}

const RAMP_NAMES = ['indigo', 'plum', 'moon', 'hoodie', 'wood', 'brass', 'parchment', 'lamp'];
function rampLine(name: string, index: number): string {
  const colours = Array.from({ length: 6 }, (_, i) => `"#${(index * 6 + i + 1).toString(16).padStart(6, '0')}"`);
  return `      ${name}: [${colours.join(', ')}]`;
}
function validVisualYaml(): string {
  return ['visual:', '  tags: {genre: g, setting: s, period: p, mood: m}', '  palette:', '    ramps:', ...RAMP_NAMES.map(rampLine), '    roles:', '      surface: {ramp: indigo, step: 1}', '      surfaceRaised: {ramp: indigo, step: 2}', '      text: {ramp: parchment, step: 5}', '      textMuted: {ramp: parchment, step: 3}', '      accent: {ramp: brass, step: 5}', '      accentText: {ramp: wood, step: 1}', '      danger: {ramp: lamp, step: 4}', '      focus: {ramp: brass, step: 4}', '  typography: {display: press-start-2p, body: vt323}', '  frames: {variant: panel}', '  rendering: pixel', '  ambience: []'].join('\n');
}

afterEach(() => {
  for (const dir of createdDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('loadWorld', () => {
  it('throws when id is missing', () => {
    const dir = makeWorldDir({
      'world.yaml': [
        'title: W',
        'startScene: s',
        'scenes: [s]',
        'characters: []',
        'flags: []',
        validVisualYaml(),
        '',
      ].join('\n'),
      'scenes/s.yaml': sceneFixture('s'),
    });

    expect(() => loadWorld(dir)).toThrow(/id/);
  });

  it('throws naming s2.yaml when a listed scene file is missing', () => {
    const dir = makeWorldDir({
      'world.yaml': [
        'id: w',
        'title: W',
        'startScene: s',
        'scenes: [s, s2]',
        'characters: []',
        'flags: []',
        validVisualYaml(),
        '',
      ].join('\n'),
      'scenes/s.yaml': sceneFixture('s'),
    });

    expect(() => loadWorld(dir)).toThrow(/s2\.yaml/);
  });

  it('throws when a scene file declares a different id than listed', () => {
    const dir = makeWorldDir({
      'world.yaml': [
        'id: w',
        'title: W',
        'startScene: s',
        'scenes: [s]',
        'characters: []',
        'flags: []',
        validVisualYaml(),
        '',
      ].join('\n'),
      'scenes/s.yaml': sceneFixture('other'),
    });

    expect(() => loadWorld(dir)).toThrow(/expected s/);
  });

  it('rejects object without position', () => {
    const dir = makeWorldDir({
      'world.yaml': [
        'id: w',
        'title: W',
        'startScene: s',
        'scenes: [s]',
        'characters: []',
        'flags: []',
        validVisualYaml(),
        '',
      ].join('\n'),
      'scenes/s.yaml': [
        'id: s',
        'title: S',
        'dialogue: []',
        'objects:',
        '  - id: lamp',
        '    name: Lamp',
        '    description: A lamp.',
        '    asset: objects/lamp',
        '    layer: objects',
        '    actions: []',
        '',
      ].join('\n'),
    });

    expect(() => loadWorld(dir)).toThrow(/position/);
  });

  it('returns scenes array', () => {
    const dir = makeWorldDir({
      'world.yaml': [
        'id: w',
        'title: W',
        'startScene: s',
        'scenes: [s]',
        'characters: []',
        'flags: []',
        validVisualYaml(),
        '',
      ].join('\n'),
      'scenes/s.yaml': sceneFixture('s'),
    });

    const loaded = loadWorld(dir);
    expect(Array.isArray(loaded.scenes)).toBe(true);
    expect(loaded.scenes[0].id).toBe('s');
  });
});

// A world.yaml whose visual block is replaced by `visualYaml`; every other field is valid.
function worldWithVisual(visualYaml: string): string {
  return [
    'id: w',
    'title: W',
    'startScene: s',
    'scenes: [s]',
    'characters: []',
    'flags: []',
    visualYaml,
    '',
  ].join('\n');
}

describe('loadWorld visual profile', () => {
  it('loads a world whose visual block is valid', () => {
    const dir = makeWorldDir({
      'world.yaml': worldWithVisual(validVisualYaml()),
      'scenes/s.yaml': sceneFixture('s'),
    });

    expect(loadWorld(dir).id).toBe('w');
  });

  it('rejects a world without a visual block at path visual', () => {
    const dir = makeWorldDir({
      'world.yaml': worldWithVisual(''),
      'scenes/s.yaml': sceneFixture('s'),
    });

    expect(() => loadWorld(dir)).toThrow('visual: Required');
  });

  const CASES: Array<[string, string, string]> = [
    ['more than 48 colours', 'visual.palette.ramps', validVisualYaml().replace('    roles:', '      extra: ["#000001", "#000002", "#000003", "#000004", "#000005", "#000006"]\n    roles:')],
    ['non-hex colour', 'visual.palette.ramps.brass.3', validVisualYaml().replace('"#000022"', '"#ecc84"')],
    ['unknown font', 'visual.typography.display', validVisualYaml().replace('display: press-start-2p', 'display: comic-sans')],
    ['role with missing ramp', 'visual.palette.roles.accent', validVisualYaml().replace('accent: {ramp: brass, step: 5}', 'accent: {ramp: neon, step: 5}')],
    ['role step 7', 'visual.palette.roles.accent', validVisualYaml().replace('accent: {ramp: brass, step: 5}', 'accent: {ramp: brass, step: 7}')],
    ['ramp with five colours', 'visual.palette.ramps.brass', validVisualYaml().replace(', "#000024"]', ']')],
    ['unknown frame variant', 'visual.frames.variant', validVisualYaml().replace('variant: panel', 'variant: ribbon')],
    ['non-pixel rendering', 'visual.rendering', validVisualYaml().replace('rendering: pixel', 'rendering: anime')],
  ];
  for (const [name, path, yaml] of CASES) {
    it(`rejects ${name} at ${path}`, () => {
      const dir = makeWorldDir({ 'world.yaml': worldWithVisual(yaml), 'scenes/s.yaml': sceneFixture('s') });
      expect(() => loadWorld(dir)).toThrow(path);
    });
  }
});
