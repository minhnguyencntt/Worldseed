import { describe, expect, it, vi, beforeEach } from 'vitest';
import { BootScene } from '../src/phaser/BootScene';
import type { WalkDriver } from '../src/phaser/input';

// boyWalk.ts is the single walk module. Its start and cancel entry points are replaced with spies;
// every other export keeps its real implementation so BootScene still loads unchanged.
vi.mock('../src/phaser/boyWalk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/phaser/boyWalk')>();
  return {
    ...actual,
    startBoyWalk: vi.fn(),
    cancelBoyWalk: vi.fn(),
  };
});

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

// The walk and select paths are driven through a real BootScene. Its boy walk entry points are the
// boyWalk.ts spies above, so the test checks delegation only; no Phaser runtime is started.
describe('BootScene walk and select delegate to boyWalk.ts', () => {
  beforeEach(async () => {
    const walk = await import('../src/phaser/boyWalk');
    vi.mocked(walk.startBoyWalk).mockClear();
    vi.mocked(walk.cancelBoyWalk).mockClear();
  });

  it('boyWalkTo delegates to startBoyWalk once with the scene, target 120 and an arrival callback', async () => {
    // Given a BootScene and the boy walk module mocked with spies
    const walk = await import('../src/phaser/boyWalk');
    const boot = new BootScene();
    // When walkTo is called with target 120
    boot.walkTo(120);
    // Then startBoyWalk is called exactly once with the scene, target 120 and a callback
    expect(walk.startBoyWalk).toHaveBeenCalledTimes(1);
    expect(walk.startBoyWalk).toHaveBeenCalledWith(boot, 120, expect.any(Function));
  });

  it('boyWalkSelect delegates to cancelBoyWalk once with the scene', async () => {
    // Given a BootScene and the boy walk module mocked with spies
    const walk = await import('../src/phaser/boyWalk');
    const boot = new BootScene();
    // When a click on an object runs the select path: select, set target, start
    const driver = (boot as unknown as { walkDriver: WalkDriver }).walkDriver;
    driver.select?.('object-1', { x: 0, y: 0, width: 1, height: 1 } as never);
    driver.setTarget(120);
    driver.start({ spec: { id: 'object-1', x: 120 } } as never, () => {});
    // Then cancelBoyWalk is called exactly once with the scene's walk session
    expect(walk.cancelBoyWalk).toHaveBeenCalledTimes(1);
    expect(walk.cancelBoyWalk).toHaveBeenCalledWith(boot.session);
  });
});

// The legacy scene helper module and boyWalkUpdate were removed; the frame step that replaced them is BootScene.update.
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
