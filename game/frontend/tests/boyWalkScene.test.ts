import { describe, expect, it, vi } from 'vitest';
import { BootScene } from '../src/phaser/BootScene';

// Phaser is a browser canvas runtime; BootScene's constructor and update need only the Scene base class.
vi.mock('phaser', () => ({
  default: {
    Scene: class {
      events = { once: vi.fn() };
    },
    Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  },
}));

// Bundled content is read via import.meta.glob at module load; the frame test needs none of it.
vi.mock('../src/runtime/content', () => ({
  world: {},
  scene: { id: 'scene', objects: [], characters: [] },
  manifest: { assets: [] },
  sceneSpec: {},
}));

// boyWalkScene.ts and boyWalkUpdate were removed; the frame step that replaced them is BootScene.update.
describe('boyWalkUpdate frame step: with no pending walk, a frame writes no boy.x', () => {
  it('Given a boy at x 100 and no pending walk, When the frame update runs, Then boy.x stays 100 and is never written', () => {
    // Given a BootScene whose boy.x is 100 and whose x setter is observed
    const boot = new BootScene();
    let boyX = 100;
    const boyXWrites = vi.fn();
    Object.defineProperty(boot.boy, 'x', {
      get: () => boyX,
      set: (value: number) => { boyXWrites(value); boyX = value; },
      configurable: true,
    });
    // When the frame update runs with no pending walk
    boot.update(0, 16);
    // Then boy.x is still 100 and nothing wrote it
    expect(boyX).toBe(100);
    expect(boyXWrites).not.toHaveBeenCalled();
  });
});
