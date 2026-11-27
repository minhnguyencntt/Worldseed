import { resolveFacing } from '@game/engine/characterAnimation';
import type { Characters } from './characters';
import type { BoyWalkSession } from './boyWalkScene';
import type { ObjectBounds } from './events';

// The pending walk target: the clicked object id and its canvas bounds, plus the walk target x.
export interface PendingWalkTarget {
  id: string | null;
  bounds: ObjectBounds | null;
  x: number;
}

// Keyed by the scene's BoyWalkScene object, so only this module reads or writes a scene's pending target.
const pendingWalkTarget = new WeakMap<BoyWalkScene, PendingWalkTarget>();

function pendingOf(scene: BoyWalkScene): PendingWalkTarget {
  let pending = pendingWalkTarget.get(scene);
  if (!pending) {
    pending = { id: null, bounds: null, x: 0 };
    pendingWalkTarget.set(scene, pending);
  }
  return pending;
}

// Records the clicked object as the pending walk target; a later select replaces the earlier one.
export function selectPendingWalk(scene: BoyWalkScene, id: string, bounds: ObjectBounds): void {
  const pending = pendingOf(scene);
  pending.id = id;
  pending.bounds = bounds;
}

export function setPendingWalkX(scene: BoyWalkScene, x: number): void {
  pendingOf(scene).x = x;
}

export function getPendingWalk(scene: BoyWalkScene): PendingWalkTarget | undefined {
  return pendingWalkTarget.get(scene);
}

// Clears the pending target once its walk has arrived or the scene shuts down.
export function clearPendingWalk(scene: BoyWalkScene): void {
  pendingWalkTarget.delete(scene);
}

export { withBoySpritePlayHeld, findBoySprite } from './boySprites';

export const WALK_SPEED_PX_PER_S = 60;
export const WALK_SPEED = 60;
export const ARRIVAL_PX = 4;

// The boy as the walk needs him: his x and facing, and a walk to a target x that calls back on arrival.
export interface BoyWalkDeps {
  x: number;
  facing: WalkFacing;
  walkTo(toX: number, onArrive: () => void): void;
}

// The boy as walkThenAct needs him: the walk deps plus the interact-then-idle play that follows arrival.
export interface WalkThenActDeps extends BoyWalkDeps {
  interactThenIdle(): void;
}

// Walks the boy to targetX, runs onArrive exactly once on arrival, then plays interact (and idle after it).
function walkThenAct(targetX: number, onArrive: () => void, boy: WalkThenActDeps): void {
  startBoyWalk(boy, targetX, () => {
    onArrive();
    boy.interactThenIdle();
  });
}

// Starts the boy walking to targetX. Facing is set from the direction of travel before the first step,
// and onArrive runs exactly once when he reaches targetX.
// With a scene instead, starts the walk to the scene's pending target: the arrival runs the action once,
// then interact, then idle, and only the newest walk completes.
export function startBoyWalk(boy: BoyWalkDeps, targetX: number, onArrive: () => void): void;
export function startBoyWalk(scene: BoyWalkScene): void;
export function startBoyWalk(
  boyOrScene: BoyWalkDeps | BoyWalkScene,
  targetX?: number,
  onArrive?: () => void,
): void {
  if (onArrive === undefined) {
    startSceneWalk(boyOrScene as BoyWalkScene);
    return;
  }
  const boy = boyOrScene as BoyWalkDeps;
  boy.facing = resolveFacing(boy.x, targetX as number, boy.facing);
  let arrived = false;
  boy.walkTo(targetX as number, () => {
    if (arrived) return;
    arrived = true;
    onArrive();
  });
}

// Each click-to-walk takes a new sequence number; a walk that completes after a later click or a cancel does nothing.
export function createBoyWalkSession(): BoyWalkSession {
  return { seq: 0 };
}

// Takes a sequence number so any walk still in flight becomes stale.
export function cancelBoyWalk(session: BoyWalkSession): void {
  session.seq++;
}

// The scene as the boy walk needs it: the boy, the walk session, the characters, the pending target,
// the walking flag, and the arrival handler that runs the clicked object's action.
export interface BoyWalkScene {
  readonly boy: BoyWalkDeps;
  readonly session: BoyWalkSession;
  characters(): Characters | null;
  target(): { id: string | null; x: number };
  setWalking(walking: boolean): void;
  arrive(id: string): boolean;
}

function startSceneWalk(scene: BoyWalkScene): void {
  scene.setWalking(true);
  const { id, x } = scene.target();
  const characters = scene.characters();
  if (id === null || !characters || typeof characters.walkTo !== 'function') return;
  // Each walk takes a new sequence number: a walk that completes after a later click or a shutdown does nothing.
  const seq = ++scene.session.seq;
  // Set by the arrival action: interact plays only when this walk's own arrival ran the action.
  let performed = false;
  const boy = scene.boy;
  const deps: WalkThenActDeps = {
    get x() { return boy.x; },
    set x(v: number) { boy.x = v; },
    get facing() { return boy.facing; },
    set facing(v: WalkFacing) { boy.facing = v; },
    walkTo: (toX, onArrive) => boy.walkTo(toX, onArrive),
    interactThenIdle: () => {
      if (performed) playArrivalInteract(scene.characters());
    },
  };
  try {
    // Facing follows the walk direction before the first step. The tween's arrival runs the action once, then interact, then idle.
    walkThenAct(
      x,
      () => {
        performed = seq === scene.session.seq && scene.arrive(id);
        // Arrival consumes the pending target, but only for the newest walk: a stale walk must not clear a later target.
        if (seq === scene.session.seq) clearPendingWalk(scene);
      },
      deps,
    );
  } catch {
    // The tween could not start (a scene without tween support): update() still reports arrival from the walk controller.
  }
}

export interface BoyWalkDriver {
  start(targetX: number, onArrive: () => void): void;
  cancel(): void;
}

// Owns the walk token: each start takes a new one, and cancel takes one too, so a walk that completes
// after a later start or a cancel never calls its onArrive.
export function createBoyWalkDriver(boy: BoyWalkDeps): BoyWalkDriver {
  let token = 0;
  return {
    start(targetX, onArrive) {
      const current = ++token;
      startBoyWalk(boy, targetX, () => {
        if (current === token) onArrive();
      });
    },
    cancel() {
      token++;
    },
  };
}

// Arrival plays interact, then idle once interact completes. Doubles that only expose play keep the older chain.
export function playArrivalInteract(characters: Characters | null): void {
  if (characters && typeof characters.interactThenIdle === 'function') {
    characters.interactThenIdle();
  } else {
    characters?.play('boy', 'interact', () => characters.play('boy', 'idle'));
  }
}

export function stepTowards(x: number, targetX: number, dtMs: number): number {
  const step = (WALK_SPEED_PX_PER_S * dtMs) / 1000;
  const delta = targetX - x;
  if (Math.abs(delta) <= step) return targetX;
  return x + Math.sign(delta) * step;
}

// Moves current toward target by at most WALK_SPEED px per second, never past target.
export function stepWalk(current: number, target: number, deltaMs: number): number {
  const max = (WALK_SPEED * deltaMs) / 1000;
  const d = target - current;
  if (Math.abs(d) <= max) return target;
  return current + Math.sign(d) * max;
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
