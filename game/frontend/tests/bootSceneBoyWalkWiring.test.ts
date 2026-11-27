import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Source of BootScene read as text: the wiring test checks what the file contains, not what it runs.
const source = readFileSync(resolve(__dirname, '..', 'src/phaser/BootScene.ts'), 'utf8');

describe('bootSceneBoyWalkWiring', () => {
  it('BootScene.ts is under 200 lines', () => {
    // Scenario: Given BootScene.ts on disk, When its lines are counted, Then there are fewer than 200 lines.
    expect(source.split('\n').length).toBeLessThan(200);
  });

  it('BootScene.ts imports startBoyWalk from ./boyWalk and holds no walkSeq or WalkThenActDeps wiring', () => {
    // Scenario: Given BootScene.ts on disk, When its imports and identifiers are read, Then startBoyWalk is imported from ./boyWalk and walkSeq or WalkThenActDeps never appears.
    expect(source).toMatch(/import \{[^}]*startBoyWalk[^}]*\} from '\.\/boyWalk'/);
    expect(source).not.toMatch(/walkSeq|WalkThenActDeps/);
  });
});
