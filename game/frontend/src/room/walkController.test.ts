import { describe, expect, it } from 'vitest';
import { boysRoom } from './rooms/boysRoom';
import { createWalkController, directionForKey, CELL_SIZE } from './walkController';

const cs = CELL_SIZE;

function blockedCellSet(): Set<string> {
  const set = new Set<string>();
  for (const a of boysRoom.blocked) {
    for (let y = Math.floor(a.y / cs); y < Math.ceil((a.y + a.height) / cs); y++) {
      for (let x = Math.floor(a.x / cs); x < Math.ceil((a.x + a.width) / cs); x++) {
        set.add(`${x},${y}`);
      }
    }
  }
  return set;
}

const center = (c: { x: number; y: number }) => ({ x: c.x * cs + cs / 2, y: c.y * cs + cs / 2 });

function make(startCell: { x: number; y: number }) {
  return createWalkController({ room: boysRoom, start: center(startCell) });
}

function walkToEnd(c: ReturnType<typeof make>, visit: (cell: { x: number; y: number }) => void) {
  let guard = 1000;
  while (c.state === 'walking' && guard-- > 0) {
    c.advance();
    visit({ ...c.cell });
  }
  expect(guard).toBeGreaterThan(0);
}

describe('walkController', () => {
  it('starts idle on its start cell, facing down', () => {
    const c = make({ x: 16, y: 12 });
    expect(c.cell).toEqual({ x: 16, y: 12 });
    expect(c.state).toBe('idle');
    expect(c.facing).toBe('down');
    expect(c.animationKey).toBe('idle-down');
  });

  it('walks around furniture to a tapped floor point behind it, never entering a blocked cell', () => {
    const blocked = blockedCellSet();
    const c = make({ x: 24, y: 14 });
    // target is directly behind the table (table covers x 22-25, y 10-12)
    expect(c.tapTo(center({ x: 24, y: 9 }))).toBe(true);
    expect(c.state).toBe('walking');
    const path = c.path;
    expect(path.length).toBeGreaterThan(5);
    expect(path[path.length - 1]).toEqual({ x: 24, y: 9 });
    for (const cell of path) expect(blocked.has(`${cell.x},${cell.y}`)).toBe(false);

    const visited: { x: number; y: number }[] = [];
    walkToEnd(c, (cell) => visited.push(cell));
    for (const cell of visited) expect(blocked.has(`${cell.x},${cell.y}`)).toBe(false);
    expect(c.cell).toEqual({ x: 24, y: 9 });
    expect(c.state).toBe('idle');
    expect(c.animationKey.startsWith('idle-')).toBe(true);
  });

  it('plays the walk animation matching the direction while moving', () => {
    const c = make({ x: 16, y: 12 });
    c.tapTo(center({ x: 20, y: 12 }));
    c.advance();
    expect(c.facing).toBe('right');
    expect(c.animationKey).toBe('walk-right');
  });

  it('does not move for a tap on a blocked cell', () => {
    const c = make({ x: 16, y: 12 });
    expect(c.tapTo(center({ x: 24, y: 11 }))).toBe(false); // inside the table
    expect(c.state).toBe('idle');
    expect(c.cell).toEqual({ x: 16, y: 12 });
  });

  it('does not move for a tap outside the room', () => {
    const c = make({ x: 16, y: 12 });
    expect(c.tapTo({ x: -50, y: 500 })).toBe(false);
    expect(c.cell).toEqual({ x: 16, y: 12 });
    expect(c.state).toBe('idle');
  });

  it('moves exactly one cell for each arrow or WASD direction', () => {
    const dirs = [
      ['up', 0, -1],
      ['down', 0, 1],
      ['left', -1, 0],
      ['right', 1, 0],
    ] as const;
    for (const [dir, dx, dy] of dirs) {
      const c = make({ x: 16, y: 12 });
      expect(c.step(dir)).toBe(true);
      expect(c.cell).toEqual({ x: 16 + dx, y: 12 + dy });
      expect(c.facing).toBe(dir);
    }
  });

  it('maps keyboard keys to directions', () => {
    const keys: Record<string, string> = {
      ArrowUp: 'up',
      ArrowDown: 'down',
      ArrowLeft: 'left',
      ArrowRight: 'right',
      w: 'up',
      s: 'down',
      a: 'left',
      d: 'right',
      W: 'up',
      D: 'right',
    };
    for (const [key, dir] of Object.entries(keys)) {
      expect(directionForKey(key)).toBe(dir);
    }
    expect(directionForKey('x')).toBeNull();
    expect(directionForKey('Enter')).toBeNull();
  });

  it('does not move when a key points into a wall or furniture, but still turns', () => {
    const wall = make({ x: 16, y: 4 }); // row 3 is wall
    expect(wall.step('up')).toBe(false);
    expect(wall.cell).toEqual({ x: 16, y: 4 });
    expect(wall.facing).toBe('up');
    expect(wall.state).toBe('idle');

    const table = make({ x: 21, y: 11 }); // table starts at x 22
    expect(table.step('right')).toBe(false);
    expect(table.cell).toEqual({ x: 21, y: 11 });
  });

  it('does not walk out of the room edge', () => {
    const c = make({ x: 0, y: 17 });
    expect(c.step('left')).toBe(false);
    expect(c.step('down')).toBe(false);
    expect(c.cell).toEqual({ x: 0, y: 17 });
  });

  it('re-paths from the current cell when tapped during a walk', () => {
    const c = make({ x: 16, y: 12 });
    c.tapTo(center({ x: 20, y: 14 }));
    c.advance();
    expect(c.tapTo(center({ x: 12, y: 14 }))).toBe(true);
    expect(c.path[c.path.length - 1]).toEqual({ x: 12, y: 14 });
    walkToEnd(c, () => {});
    expect(c.cell).toEqual({ x: 12, y: 14 });
    expect(c.state).toBe('idle');
  });

  it('a key press during a walk cancels the walk and moves one step', () => {
    const c = make({ x: 16, y: 12 });
    c.tapTo(center({ x: 20, y: 14 }));
    c.advance();
    const before = { ...c.cell };
    c.step('up');
    expect(c.cell).toEqual({ x: before.x, y: before.y - 1 });
    expect(c.state).toBe('idle');
    c.advance();
    expect(c.cell).toEqual({ x: before.x, y: before.y - 1 });
  });

  it('cancel() stops a walk and returns to idle', () => {
    const c = make({ x: 16, y: 12 });
    c.tapTo(center({ x: 20, y: 12 }));
    c.cancel();
    expect(c.state).toBe('idle');
    const at = { ...c.cell };
    c.advance();
    expect(c.cell).toEqual(at);
  });

  it('reports pixel position at the centre of its cell', () => {
    const c = make({ x: 16, y: 12 });
    expect(c.position).toEqual(center({ x: 16, y: 12 }));
    c.step('right');
    expect(c.position).toEqual(center({ x: 17, y: 12 }));
  });
});
