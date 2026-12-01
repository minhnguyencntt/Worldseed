export interface Cell {
  x: number;
  y: number;
}

export interface Grid {
  cols: number;
  rows: number;
  blocked: boolean[];
}

export function createGrid(cols: number, rows: number, blockedCells: Cell[]): Grid {
  const blocked = new Array<boolean>(cols * rows).fill(false);
  for (const c of blockedCells) {
    if (c.x >= 0 && c.y >= 0 && c.x < cols && c.y < rows) blocked[c.y * cols + c.x] = true;
  }
  return { cols, rows, blocked };
}

export function isFree(grid: Grid, cell: Cell): boolean {
  if (!Number.isInteger(cell.x) || !Number.isInteger(cell.y)) return false;
  if (cell.x < 0 || cell.y < 0 || cell.x >= grid.cols || cell.y >= grid.rows) return false;
  return !grid.blocked[cell.y * grid.cols + cell.x];
}

const STRAIGHT = 1;
const DIAGONAL = Math.SQRT2;

const DIRECTIONS: Cell[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 1, y: -1 },
  { x: 1, y: 1 },
  { x: -1, y: 1 },
  { x: -1, y: -1 },
];

/**
 * A* with 8-way movement; diagonal steps need both adjacent orthogonal cells
 * free. Returns the cells from start to target (start included), or null when
 * the target is blocked or unreachable.
 */
export function findPath(grid: Grid, start: Cell, target: Cell): Cell[] | null {
  if (!isFree(grid, start) || !isFree(grid, target)) return null;
  const { cols } = grid;
  const idx = (c: Cell) => c.y * cols + c.x;
  const h = (c: Cell) => {
    const dx = Math.abs(c.x - target.x);
    const dy = Math.abs(c.y - target.y);
    return STRAIGHT * (dx + dy) + (DIAGONAL - 2 * STRAIGHT) * Math.min(dx, dy);
  };

  const g = new Map<number, number>([[idx(start), 0]]);
  const parent = new Map<number, number>();
  const closed = new Set<number>();
  const open: { cell: Cell; f: number }[] = [{ cell: start, f: h(start) }];

  while (open.length > 0) {
    let best = 0;
    for (let i = 1; i < open.length; i++) {
      const a = open[i];
      const b = open[best];
      if (a.f < b.f || (a.f === b.f && idx(a.cell) < idx(b.cell))) best = i;
    }
    const { cell } = open.splice(best, 1)[0];
    const ci = idx(cell);
    if (closed.has(ci)) continue;
    closed.add(ci);

    if (cell.x === target.x && cell.y === target.y) {
      const path: Cell[] = [];
      let cur: number | undefined = ci;
      while (cur !== undefined) {
        path.push({ x: cur % cols, y: Math.floor(cur / cols) });
        cur = parent.get(cur);
      }
      return path.reverse();
    }

    for (const d of DIRECTIONS) {
      const next = { x: cell.x + d.x, y: cell.y + d.y };
      if (!isFree(grid, next)) continue;
      const diagonal = d.x !== 0 && d.y !== 0;
      if (
        diagonal &&
        (!isFree(grid, { x: cell.x + d.x, y: cell.y }) ||
          !isFree(grid, { x: cell.x, y: cell.y + d.y }))
      ) {
        continue;
      }
      const ni = idx(next);
      if (closed.has(ni)) continue;
      const cost = (g.get(ci) as number) + (diagonal ? DIAGONAL : STRAIGHT);
      if (cost < (g.get(ni) ?? Infinity)) {
        g.set(ni, cost);
        parent.set(ni, ci);
        open.push({ cell: next, f: cost + h(next) });
      }
    }
  }
  return null;
}

/**
 * Nearest free cell to `cell` (itself when free), by straight-line distance.
 * Ties go to the smaller y, then the smaller x. Null when the grid has no free cell.
 */
export function nearestFreeCell(grid: Grid, cell: Cell): Cell | null {
  if (isFree(grid, cell)) return { x: cell.x, y: cell.y };
  let best: Cell | null = null;
  let bestDist = Infinity;
  for (let y = 0; y < grid.rows; y++) {
    for (let x = 0; x < grid.cols; x++) {
      if (grid.blocked[y * grid.cols + x]) continue;
      const d = (x - cell.x) ** 2 + (y - cell.y) ** 2;
      if (d < bestDist) {
        bestDist = d;
        best = { x, y };
      }
    }
  }
  return best;
}
