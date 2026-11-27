import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as walk from '../src/phaser/boyWalk';
import type { BoyWalkScene } from '../src/phaser/boyWalk';
import { countLines } from '../src/lib/sourceSize';

const MAX_LINES = 200;

function readSource(relativeToFrontend: string): string {
  return readFileSync(resolve(__dirname, '..', relativeToFrontend), 'utf8');
}

describe('boyWalk module exports the walk start', () => {
  it('exports startBoyWalk as a function and no startSceneWalk or walkThenAct', () => {
    // Scenario: Given the boyWalk module, When its exports are read, Then startBoyWalk is a function
    // and startSceneWalk and walkThenAct are not exported.
    expect(typeof walk.startBoyWalk).toBe('function');
    expect('startSceneWalk' in walk).toBe(false);
    expect('walkThenAct' in walk).toBe(false);
  });

  it('exports the BoyWalkScene type, which is an interface and so has no runtime value', () => {
    // Scenario: Given the boyWalk module, When BoyWalkScene is used as a type, Then a conforming object is accepted.
    // BoyWalkScene is a TypeScript interface, so typeof cannot check it at runtime; the source must declare it exported.
    const source = readSource('src/phaser/boyWalk.ts');
    expect(source).toMatch(/export interface BoyWalkScene\b/);
    const scene: BoyWalkScene = {
      boy: { x: 0, facing: 'right', walkTo: () => {} },
      session: { seq: 0 },
    };
    expect(typeof scene.boy.walkTo).toBe('function');
  });
});

describe('BootScene.ts holds no walk logic', () => {
  it('holds no walk logic: it delegates to startBoyWalk, with no walkTo body and no pendingTarget field', () => {
    // Scenario: Given BootScene.ts on disk, When its source is read as text, Then startBoyWalk is called once,
    // the walkTo method body is only the delegating line, and a pendingTarget field is absent.
    const source = readSource('src/phaser/BootScene.ts');
    const startCalls = source.match(/startBoyWalk\(this,/g) ?? [];
    expect(startCalls).toHaveLength(1);
    expect(source).toMatch(/walkTo\(toX: number, onArrive: \(\) => void\): void \{\s*this\.boy\.walkTo\(toX, onArrive\);\s*\}/);
    expect(source).not.toMatch(/pendingTarget/);
  });
});

describe('line budget for the moved walk modules', () => {
  it('boyWalk.ts and BootScene.ts are each at or under 200 lines', () => {
    // Scenario: Given the boy walk modules on disk, When their line counts are read, Then each is at or under 200 lines.
    // The deleted boyWalkScene.ts is no longer measured; its absence is checked by boyWalkNoLegacyImports.test.ts.
    const files = [
      'src/phaser/boyWalk.ts',
      'src/phaser/BootScene.ts',
    ];
    for (const file of files) {
      const lines = countLines(readSource(file));
      expect(lines, `${file} line count`).toBeLessThanOrEqual(MAX_LINES);
    }
  });
});
