import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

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

  it('Given characters.ts, When its source is read, Then walkTo delegates to startBoyWalk and no walk tween remains', () => {
    // Scenario: Given the character layer, When its text is read, Then walkTo calls startBoyWalk and no tween is added for the walk.
    // REQ-261 keeps the walkTo member and makes it delegate, so the identifier is allowed; the throwaway tween is not.
    const text = readFileSync(CHARACTERS_FILE, 'utf8');
    expect(text).toMatch(/const walkTo = \(target: SceneObject \| number, onArrive: \(\) => void\): void => \{[\s\S]*?startBoyWalk\(/);
    expect(text).not.toMatch(/tweens\.add\(/);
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
