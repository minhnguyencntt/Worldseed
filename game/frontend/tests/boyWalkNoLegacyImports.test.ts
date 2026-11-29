import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({
  default: { Animations: { Events: { ANIMATION_COMPLETE: 'animationcomplete' } } },
  Animations: { Events: { ANIMATION_COMPLETE: 'animationcomplete' } },
}));
vi.mock('../src/phaser/boyWalk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/phaser/boyWalk')>();
  return { ...actual, startBoyWalk: vi.fn() };
});

import { startBoyWalk } from '../src/phaser/boyWalk';
import { createCharacters } from '../src/phaser/characters';

// The removed walk names must stay absent. This test reads the source text and does not import
// characters.ts or boyWalkScene.ts, so a broken import cannot hide a regression.

const FRONTEND_ROOT = resolve(__dirname, '..');
const PHASER_DIR = join(FRONTEND_ROOT, 'src', 'phaser');
const CHARACTERS_FILE = join(PHASER_DIR, 'characters.ts');
const BOY_WALK_SCENE_FILE = join(PHASER_DIR, 'boyWalkScene.ts');

// Names removed from the walk modules; none may be exported or called anywhere in the source.
const REMOVED_NAMES = ['walkTo', 'boyWalkTo', 'boyWalkUpdate', 'boyWalkSelect', 'boyWalkSetTarget'] as const;

// Names exported by a module's source text. A file that no longer exists exports nothing.
function exportedNames(file: string): string[] {
  if (!existsSync(file)) return [];
  const text = readFileSync(file, 'utf8');
  const names: string[] = [];
  for (const m of text.matchAll(/\bexport\s+(?:async\s+)?(?:const|let|var|function\*?|class)\s+([A-Za-z_$][\w$]*)/g)) {
    names.push(m[1]);
  }
  for (const m of text.matchAll(/\bexport\s*\{([^}]*)\}/g)) {
    for (const part of m[1].split(',')) {
      const name = part.trim().split(/\s+as\s+/).pop();
      if (name) names.push(name);
    }
  }
  return names;
}

describe('characters.ts no longer exports walkTo', () => {
  it('Given characters.ts, When its source is read, Then walkTo is not exported', () => {
    // Scenario: Given the character layer, When its exports are read, Then the walkTo tween is absent.
    expect(exportedNames(CHARACTERS_FILE)).not.toContain('walkTo');
  });

  it('characters.walkTo starts a walk through startBoyWalk', () => {
    // Scenario: Given the character layer, When walkTo(200) is called, Then startBoyWalk is called once with the scene, 200 and onArrive.
    const scene = { anims: { exists: vi.fn(() => false), create: vi.fn(), remove: vi.fn() }, textures: { exists: vi.fn(() => false) } };
    const input = { bindCharacter: vi.fn() };
    const characters = createCharacters(scene as never, [], { assets: [] } as never, (id: string) => id, input as never);
    const onArrive = vi.fn();
    characters.walkTo(200, onArrive);
    expect(startBoyWalk).toHaveBeenCalledTimes(1);
    expect(vi.mocked(startBoyWalk).mock.calls[0][0]).toBe(scene);
    expect(vi.mocked(startBoyWalk).mock.calls[0][1]).toBe(200);
    expect(vi.mocked(startBoyWalk).mock.calls[0][2]).toBe(onArrive);
    expect(vi.mocked(startBoyWalk).mock.calls[0]).toHaveLength(4);
    characters.dispose();
  });
});

describe('boyWalkScene.ts exports none of the removed walk names', () => {
  it('Given boyWalkScene.ts, When its exports are read, Then boyWalkTo, boyWalkUpdate, boyWalkSelect and boyWalkSetTarget are absent', () => {
    // Scenario: Given the legacy scene module, When its exports are read, Then none of the four removed names is exported.
    // The file is deleted, so it exports nothing and each removed name is absent.
    const names = exportedNames(BOY_WALK_SCENE_FILE);
    for (const removed of ['boyWalkTo', 'boyWalkUpdate', 'boyWalkSelect', 'boyWalkSetTarget']) {
      expect(names, `${removed} must not be exported`).not.toContain(removed);
    }
  });
});

describe('no removed boy-walk name is called or exported in the phaser source', () => {
  it('Given the phaser source, When each removed boy-walk name is searched as an identifier, Then none appears', () => {
    // Scenario: Given every phaser source file, When the four removed scene names are searched, Then none appears as an identifier.
    // BootScene.walkTo is kept on purpose (REQ-249), so only the four scene-module names are scanned here.
    const SCENE_NAMES = REMOVED_NAMES.filter((name) => name !== 'walkTo');
    const files = ['BootScene.ts', 'characters.ts', 'boyWalk.ts', 'input.ts', 'buildScene.ts'].map((f) => join(PHASER_DIR, f));
    const offenders: Record<string, string[]> = {};
    for (const file of files) {
      if (!existsSync(file)) continue;
      const text = readFileSync(file, 'utf8');
      const hits = SCENE_NAMES.filter((name) => new RegExp(`\\b${name}\\b`).test(text));
      if (hits.length > 0) offenders[file.slice(FRONTEND_ROOT.length + 1)] = [...hits];
    }
    expect(offenders).toEqual({});
  });
});
