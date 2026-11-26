import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SceneObject } from '@game/entities/SceneObject';
import { createInputLayer, type InputPlugin, type WalkDriver } from '../src/phaser/input';

// Mock the event bus at its boundary so the test can see every emit the click path makes.
const emitMock = vi.hoisted(() => vi.fn());
vi.mock('../src/phaser/events', () => ({
  phaserToReact: { emit: emitMock, on: vi.fn(), off: vi.fn(), clear: vi.fn() },
}));

// Fake SceneObject: only the members input.ts touches. onInteract keeps the handler so the test
// can click the object the way Phaser would.
interface FakeObject {
  spec: { id: string; position: { x: number } };
  isFocused: boolean;
  focus: () => void;
  blur: () => void;
  handleKey: ReturnType<typeof vi.fn>;
  onInteract: (fn: () => void) => void;
  onHoverChange: ReturnType<typeof vi.fn>;
  click: () => void;
}

function fakeObject(id: string, x: number): FakeObject {
  let interact: (() => void) | null = null;
  const obj: FakeObject = {
    spec: { id, position: { x } },
    isFocused: false,
    focus: () => {
      obj.isFocused = true;
    },
    blur: () => {
      obj.isFocused = false;
    },
    handleKey: vi.fn(),
    onInteract: (fn) => {
      interact = fn;
    },
    onHoverChange: vi.fn(),
    click: () => {
      if (!interact) throw new Error(`object ${id} has no interact listener`);
      interact();
    },
  };
  return obj;
}

// Fake walk controller. It records the target x of each click and every start call, keeps a
// single pending target, and reports arrival to the callbacks it was given. arriveAtTarget()
// stands in for the boy reaching whatever target is pending now.
function fakeWalk(idForX: (x: number) => string) {
  let target: number | null = null;
  let starts = 0;
  const arrivalCallbacks: Array<(id: string) => void> = [];
  const driver: WalkDriver = {
    setTarget: vi.fn((x: number) => {
      target = x;
    }),
    start: vi.fn(() => {
      starts += 1;
    }),
  };
  return {
    driver,
    lastTarget: (): number | null => target,
    startCount: (): number => starts,
    onArrive: (fn: (id: string) => void): void => {
      arrivalCallbacks.push(fn);
    },
    arriveAtTarget: (): void => {
      if (target === null) return;
      const id = idForX(target);
      target = null;
      for (const fn of arrivalCallbacks) fn(id);
    },
  };
}

const fakeInput = (): InputPlugin => ({ keyboard: { on: vi.fn(), off: vi.fn() } });

describe('input layer walk on object click', () => {
  it('second click replaces target: clicking A then B before arrival leaves the target at 300 and never reports arrival for A', () => {
    // Given object A at position.x 120 and object B at position.x 300, walking through a fake controller
    // that records the arrival id of every arrival it reports
    const a = fakeObject('A', 120);
    const b = fakeObject('B', 300);
    const walk = fakeWalk((x) => (x === 120 ? 'A' : x === 300 ? 'B' : 'unknown'));
    const arrivedIds: string[] = [];
    walk.onArrive((id) => arrivedIds.push(id));
    const layer = createInputLayer(
      fakeInput(),
      [a, b] as unknown as SceneObject[],
      { scrollX: 0, scrollY: 0 },
      walk.driver,
    );
    try {
      // When A is clicked, then B is clicked before the boy reaches A
      a.click();
      b.click();

      // Then the final walk target is 300 and the walk was started on each click
      expect(walk.lastTarget()).toBe(300);
      expect(walk.startCount()).toBe(2);

      // And when the boy arrives, only B's arrival is reported and A's never is
      walk.arriveAtTarget();
      expect(arrivedIds).not.toContain('A');
      expect(arrivedIds).toEqual(['B']);
    } finally {
      layer.destroy();
    }
  });
});

describe('input layer walk on object click at position.x 120', () => {
  beforeEach(() => {
    emitMock.mockClear();
  });

  it('click at position.x 120 sets the walk target to 120, starts the walk once, and never emits objectClick', () => {
    // Given one object at position.x 120 and a walk driver whose setTarget and start are spies
    const obj = fakeObject('A', 120);
    const walk: WalkDriver = { setTarget: vi.fn(), start: vi.fn() };
    const layer = createInputLayer(
      fakeInput(),
      [obj] as unknown as SceneObject[],
      { scrollX: 0, scrollY: 0 },
      walk,
    );
    try {
      // When the pointer clicks the object
      obj.click();

      // Then the walk target is set to 120, the walk starts once, and no objectClick is emitted
      expect(walk.setTarget).toHaveBeenCalledWith(120);
      expect(walk.start).toHaveBeenCalledTimes(1);
      expect(emitMock).not.toHaveBeenCalledWith('objectClick', expect.anything());
    } finally {
      layer.destroy();
    }
  });
});
