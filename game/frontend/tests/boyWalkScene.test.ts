import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { startSceneWalk, type BoyWalkScene } from '../src/phaser/boyWalkScene';
import { countLines } from '../src/lib/sourceSize';

const MAX_LINES = 200;

function readSource(relativeToFrontend: string): string {
  return readFileSync(resolve(__dirname, '..', relativeToFrontend), 'utf8');
}

describe('boyWalkScene module exports', () => {
  it('exports startSceneWalk as a function', () => {
    // Scenario: Given the boyWalkScene module, When startSceneWalk is imported, Then it is a function.
    expect(typeof startSceneWalk).toBe('function');
  });

  it('exports the BoyWalkScene type, which is an interface and so has no runtime value', () => {
    // Scenario: Given the boyWalkScene module, When BoyWalkScene is used as a type, Then a conforming object is accepted.
    // BoyWalkScene is a TypeScript interface, so typeof cannot check it at runtime; the source must declare it exported.
    const source = readSource('src/phaser/boyWalkScene.ts');
    expect(source).toMatch(/export interface BoyWalkScene\b/);
    const scene: BoyWalkScene = {
      boy: { x: 0, facing: 'right', walkTo: () => {} } as unknown as BoyWalkScene['boy'],
      session: { seq: 0 },
      characters: () => null,
      target: () => ({ id: null, x: 0 }),
      setWalking: () => {},
      arrive: () => false,
    };
    expect(typeof scene.arrive).toBe('function');
  });
});

describe('boyWalk.ts no longer defines the moved scene-walk code', () => {
  it('does not define startSceneWalk or BoyWalkScene', () => {
    // Scenario: Given boyWalk.ts on disk, When its source is read, Then it contains neither the moved function nor the moved interface.
    const source = readSource('src/phaser/boyWalk.ts');
    expect(source).not.toContain('export function startSceneWalk');
    expect(source).not.toContain('function startSceneWalk');
    expect(source).not.toContain('class BoyWalkScene');
    expect(source).not.toMatch(/export interface BoyWalkScene\b/);
    expect(source).not.toMatch(/export function createBoyWalkSession\b/);
    expect(source).not.toMatch(/export function cancelBoyWalk\b/);
  });
});

describe('line budget for the moved walk modules', () => {
  it('boyWalk.ts, boyWalkScene.ts and BootScene.ts are each at or under 200 lines', () => {
    // Scenario: Given the boy walk modules on disk, When their line counts are read, Then each is at or under 200 lines.
    const files = [
      'src/phaser/boyWalk.ts',
      'src/phaser/boyWalkScene.ts',
      'src/phaser/BootScene.ts',
    ];
    for (const file of files) {
      const lines = countLines(readSource(file));
      expect(lines, `${file} line count`).toBeLessThanOrEqual(MAX_LINES);
    }
  });
});
