import { createGrid, findPath, isFree, type Cell, type Grid } from './pathfinding';
import type { Point, Room } from './types';

/** Size of one walkable grid cell in room pixels. */
export const CELL_SIZE = 10;

export type Direction = 'up' | 'down' | 'left' | 'right';
export type WalkState = 'idle' | 'walking';

const KEY_DIRECTIONS: Record<string, Direction> = {
  arrowup: 'up',
  arrowdown: 'down',
  arrowleft: 'left',
  arrowright: 'right',
  w: 'up',
  s: 'down',
  a: 'left',
  d: 'right',
};

const DELTAS: Record<Direction, Cell> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

export function directionForKey(key: string): Direction | null {
  return KEY_DIRECTIONS[key.toLowerCase()] ?? null;
}

export function buildGrid(room: Room): Grid {
  const cols = Math.ceil(room.width / CELL_SIZE);
  const rows = Math.ceil(room.height / CELL_SIZE);
  const cells: Cell[] = [];
  for (const a of room.blocked) {
    for (let y = Math.floor(a.y / CELL_SIZE); y < Math.ceil((a.y + a.height) / CELL_SIZE); y++) {
      for (let x = Math.floor(a.x / CELL_SIZE); x < Math.ceil((a.x + a.width) / CELL_SIZE); x++) {
        cells.push({ x, y });
      }
    }
  }
  return createGrid(cols, rows, cells);
}

function onlyGrazesFurniture(room: Room, c: Cell): boolean {
  const cx = c.x * CELL_SIZE + CELL_SIZE / 2;
  const cy = c.y * CELL_SIZE + CELL_SIZE / 2;
  return !room.blocked.some((a) => cx >= a.x && cx < a.x + a.width && cy >= a.y && cy < a.y + a.height);
}

function directionBetween(from: Cell, to: Cell): Direction {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'right' : 'left';
  if (dy !== 0) return dy > 0 ? 'down' : 'up';
  return dx > 0 ? 'right' : 'left';
}

export interface WalkController {
  readonly cell: Cell;
  readonly position: Point;
  readonly state: WalkState;
  readonly facing: Direction;
  readonly animationKey: string;
  /** Cells still to walk, excluding the current cell. */
  readonly path: Cell[];
  tapTo(point: Point): boolean;
  step(direction: Direction): boolean;
  advance(): void;
  cancel(): void;
}

export function createWalkController(options: { room: Room; start: Point }): WalkController {
  const grid = buildGrid(options.room);
  const toCell = (p: Point): Cell => ({ x: Math.floor(p.x / CELL_SIZE), y: Math.floor(p.y / CELL_SIZE) });

  let cell = toCell(options.start);
  let path: Cell[] = [];
  let state: WalkState = 'idle';
  let facing: Direction = 'down';

  const stop = () => {
    path = [];
    state = 'idle';
  };

  return {
    get cell() {
      return cell;
    },
    get position() {
      return { x: cell.x * CELL_SIZE + CELL_SIZE / 2, y: cell.y * CELL_SIZE + CELL_SIZE / 2 };
    },
    get state() {
      return state;
    },
    get facing() {
      return facing;
    },
    get animationKey() {
      return `${state === 'walking' ? 'walk' : 'idle'}-${facing}`;
    },
    get path() {
      return path;
    },
    tapTo(point) {
      if (point.x < 0 || point.y < 0 || point.x >= options.room.width || point.y >= options.room.height) {
        return false;
      }
      const target = toCell(point);
      if (target.x === cell.x && target.y === cell.y) return false;
      let searchGrid = grid;
      if (!isFree(grid, target)) {
        // A cell that only grazes furniture (its centre is outside every blocked
        // area) is a valid destination; a tap on the furniture itself is not.
        if (!onlyGrazesFurniture(options.room, target)) return false;
        searchGrid = { ...grid, blocked: grid.blocked.slice() };
        searchGrid.blocked[target.y * grid.cols + target.x] = false;
      }
      const found = findPath(searchGrid, cell, target);
      if (!found || found.length < 2) return false;
      path = found.slice(1);
      state = 'walking';
      facing = directionBetween(cell, path[0]);
      return true;
    },
    step(direction) {
      stop();
      facing = direction;
      const d = DELTAS[direction];
      const next = { x: cell.x + d.x, y: cell.y + d.y };
      if (!isFree(grid, next)) return false;
      cell = next;
      return true;
    },
    advance() {
      if (state !== 'walking' || path.length === 0) return stop();
      const next = path.shift() as Cell;
      facing = directionBetween(cell, next);
      cell = next;
      if (path.length === 0) state = 'idle';
    },
    cancel: stop,
  };
}
