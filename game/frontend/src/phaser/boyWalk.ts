import { resolveFacing } from '@game/engine/characterAnimation';

export const WALK_SPEED_PX_PER_S = 60;
export const ARRIVAL_PX = 4;

// The boy as the walk needs him: his x and facing, and a walk to a target x that calls back on arrival.
export interface BoyWalkDeps {
  x: number;
  facing: WalkFacing;
  walkTo(toX: number, onArrive: () => void): void;
}

// Starts the boy walking to targetX. Facing is set from the direction of travel before the first step,
// and onArrive runs exactly once when he reaches targetX.
export function startBoyWalk(boy: BoyWalkDeps, targetX: number, onArrive: () => void): void {
  boy.facing = resolveFacing(boy.x, targetX, boy.facing);
  let arrived = false;
  boy.walkTo(targetX, () => {
    if (arrived) return;
    arrived = true;
    onArrive();
  });
}

export function stepTowards(x: number, targetX: number, dtMs: number): number {
  const step = (WALK_SPEED_PX_PER_S * dtMs) / 1000;
  const delta = targetX - x;
  if (Math.abs(delta) <= step) return targetX;
  return x + Math.sign(delta) * step;
}

export type WalkFacing = 'left' | 'right'
export interface WalkChoice { animation: 'walk-left' | 'walk-right' | 'idle'; facing: WalkFacing }
export type WalkAnimation = WalkChoice['animation'];

export function chooseWalkAnimation(boyX: number, targetX: number, facing: WalkFacing): WalkChoice {
  const dx = targetX - boyX
  if (dx > ARRIVAL_PX) return { animation: 'walk-right', facing: 'right' }
  if (-dx > ARRIVAL_PX) return { animation: 'walk-left', facing: 'left' }
  return { animation: 'idle', facing }
}

export function createBoyWalkController(startX: number, onArrive: () => void) {
  let x = startX;
  let target: number | null = null;
  let arrived = false;
  return {
    setTarget(t: number) { target = t; arrived = false; },
    update(dtMs: number): number {
      if (target === null) return x;
      x = stepTowards(x, target, dtMs);
      if (!arrived && Math.abs(target - x) <= ARRIVAL_PX) {
        arrived = true;
        onArrive();
      }
      return x;
    },
  };
}
