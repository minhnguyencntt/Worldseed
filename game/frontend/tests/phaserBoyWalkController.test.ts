// UNIT-505 (REQ-246, ACT-SG17-2): the removed controller API is not exported by boyWalk.ts.
// Only the walk module is imported; no Phaser, no network.
import { describe, it, expect } from 'vitest';
import * as boyWalk from '../src/phaser/boyWalk';

describe('boyWalk.ts exports no legacy controller API', () => {
  it('no_controller_exports: createBoyWalkController, stepTowards and BoyWalkController are not exported', () => {
    // Given the walk mover module boyWalk.ts is the only walk module,
    // When its export namespace is inspected,
    // Then none of the removed controller symbols is present.
    const walkModule = boyWalk as Record<string, unknown>;
    expect(walkModule.createBoyWalkController).toBeUndefined();
    expect(walkModule.stepTowards).toBeUndefined();
    expect(walkModule.BoyWalkController).toBeUndefined();
  });
});
