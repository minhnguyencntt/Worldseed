import { describe, expect, it } from 'vitest';

// UNIT-546: boyWalkScene.ts is deleted and boyWalk.ts is the single walk entry point.
// Pure module-resolution checks: no app, browser, server or Phaser runtime is started.
describe('boyWalkScene module is removed', () => {
  it('boyWalkScene is removed', async () => {
    // Given the deleted src/phaser/boyWalkScene module, When it is imported, Then the import rejects.
    // The specifier is held in a variable so Vite's import analysis does not fail the whole file at transform time;
    // resolution happens at runtime, where the missing file makes the import reject.
    const removedModule = '../src/phaser/boyWalkScene';
    await expect(import(/* @vite-ignore */ removedModule)).rejects.toThrow();
  });
});

describe('boyWalk module exports the kept walk API', () => {
  it('boyWalk exports the kept API', async () => {
    // Given the src/phaser/boyWalk module, When it is imported, Then startBoyWalk and cancelBoyWalk are functions
    const m = await import('../src/phaser/boyWalk');
    expect(typeof m.startBoyWalk).toBe('function');
    expect(typeof m.cancelBoyWalk).toBe('function');
  });
});
