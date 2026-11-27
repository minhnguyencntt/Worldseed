import type { Characters } from './characters';
import {
  playArrivalInteract,
  walkThenAct,
  type BoyWalkDeps,
  type WalkFacing,
  type WalkThenActDeps,
} from './boyWalk';

// Each click-to-walk takes a new sequence number; a walk that completes after a later click or a cancel does nothing.
export interface BoyWalkSession {
  seq: number;
}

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

export function startSceneWalk(scene: BoyWalkScene): void {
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
      },
      deps,
    );
  } catch {
    // The tween could not start (a scene without tween support): update() still reports arrival from the walk controller.
  }
}
