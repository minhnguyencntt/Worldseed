import { describe, it, expect, vi } from 'vitest';

// Phaser is an external dependency of boyWalk.ts's import graph; mock it so the module loads without a browser.
vi.mock('phaser', () => ({ default: {}, Scene: class {}, GameObjects: {} }));

import * as walk from '../src/phaser/boyWalk';

// UNIT-414 (REQ-204): boyWalk.ts exposes exactly one walk start entry point.
describe('boyWalk.ts walk start entry point', () => {
  it('exports_one_walk_entry_point: Given boyWalk.ts, When imported, Then startBoyWalk is a function taking three parameters', () => {
    const startBoyWalk = walk.startBoyWalk;
    expect(typeof startBoyWalk).toBe('function');
    expect(startBoyWalk.length).toBe(3);
  });

  it('exports_one_walk_entry_point: Given boyWalk.ts, When imported, Then no other walk start helper is exported', () => {
    expect('walkThenAct' in walk).toBe(false);
    expect('startSceneWalk' in walk).toBe(false);
  });
});
