import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// BootScene source read as text: this test checks the wiring in the file, not what the scene runs.
const src = readFileSync(resolve(__dirname, '..', 'src/phaser/BootScene.ts'), 'utf8');

describe('bootSceneBoyWalk', () => {
  it('BootScene imports startBoyWalk from ./boyWalk', () => {
    // Scenario: Given BootScene.ts on disk, When its imports are read, Then startBoyWalk is imported from './boyWalk'.
    expect(src).toMatch(/import \{[^}]*startBoyWalk[^}]*\} from '\.\/boyWalk'/);
  });

  it('BootScene does not construct WalkThenActDeps', () => {
    // Scenario: Given BootScene.ts on disk, When its source is searched for a WalkThenActDeps construction, Then none is found.
    expect(src).not.toMatch(/new WalkThenActDeps/);
    expect(src).not.toMatch(/WalkThenActDeps\s*=\s*\{/);
  });
});
