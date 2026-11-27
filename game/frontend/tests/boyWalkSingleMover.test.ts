import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { startBoyWalk } from '../src/phaser/boyWalk';
import { performObjectAction } from '../src/runtime/objectActions';

// Phaser is mocked: boyWalk.ts only reaches the engine through its sprite helpers, so the mock keeps that import inert.
vi.mock('phaser', () => ({ default: { Scene: class {} } }));
// performObjectAction is a collaborator (the action runner), so it is a spy here and the real walk runs against it.
vi.mock('../src/runtime/objectActions', () => ({ performObjectAction: vi.fn() }));

const SRC_DIR = resolve(__dirname, '..', 'src');

// Every .ts file under game/frontend/src, as [path relative to src (posix separators), file text].
function readSourceFiles(dir: string = SRC_DIR): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...readSourceFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      out.push([relative(SRC_DIR, full).split('\\').join('/'), readFileSync(full, 'utf8')]);
    }
  }
  return out;
}

beforeEach(() => {
  vi.clearAllMocks();
});

// A fake scene: the boy's walkTo records each walk and its arrival callback, so the test decides when each walk arrives.
interface RecordedWalk { toX: number; onArrive: () => void }

function fakeScene(boyX: number) {
  const walks: RecordedWalk[] = [];
  const scene = {
    boy: {
      x: boyX,
      facing: 'right' as const,
      walkTo: (toX: number, onArrive: () => void) => { walks.push({ toX, onArrive }); },
    },
    session: { seq: 0 },
  };
  return { scene: scene as unknown as Parameters<typeof startBoyWalk>[0], walks };
}

// A clickable object whose walk target is x, with one action so the arrival action has a known id.
function sceneObjectAt(id: string, x: number) {
  return { spec: { id, position: { x, y: 0 }, actions: [{ id: 'inspect' }] } } as unknown as Parameters<typeof startBoyWalk>[1];
}

// Given a boy walking to the desk at x 100,
// When a second startBoyWalk retargets him to the bed at x 20 before he arrives,
// Then the pending target is the second one and the earlier onArrive is never called.
describe('single mover: a second startBoyWalk replaces the pending target', () => {
  it('the earlier onArrive is never called after retarget, and the second onArrive runs once', () => {
    const { scene, walks } = fakeScene(0);
    const firstArrive = vi.fn();
    const secondArrive = vi.fn();

    startBoyWalk(scene, sceneObjectAt('desk', 100), firstArrive);
    startBoyWalk(scene, sceneObjectAt('bed', 20), secondArrive);
    expect(walks.map((w) => w.toX)).toEqual([100, 20]);

    // The first walk's tween reports arrival after the retarget: it must do nothing, so neither
    // the earlier onArrive nor the pending (second) target's action and onArrive may run yet.
    walks[0].onArrive();
    expect(firstArrive).not.toHaveBeenCalled();
    expect(secondArrive).not.toHaveBeenCalled();
    expect(performObjectAction).not.toHaveBeenCalled();

    // The second walk arrives: its action and onArrive run exactly once.
    walks[1].onArrive();
    expect(secondArrive).toHaveBeenCalledTimes(1);
    expect(firstArrive).not.toHaveBeenCalled();
    expect(performObjectAction).toHaveBeenCalledTimes(1);
    expect(performObjectAction).toHaveBeenCalledWith('bed', 'inspect');
  });
});

// Given the single mover rule, When every source file is scanned for boy.x assignments, Then only boyWalk.ts assigns boy.x.
describe('boy.x writers in frontend source', () => {
  it('only boyWalk.ts assigns boy.x', () => {
    const writer = /boy\.x\s*=/;
    const writers = readSourceFiles()
      .filter(([, text]) => writer.test(text))
      .map(([file]) => file);
    expect(writers).toEqual(['phaser/boyWalk.ts']);
  });
});
