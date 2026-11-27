import {
  clearPendingWalk,
  getPendingWalk,
  selectPendingWalk,
  setPendingWalkX,
  stepBoyWalkX,
  type BoyWalkScene,
  type PendingWalkTarget,
  type WalkFacing,
} from './boyWalk';
import type { BoyWalkController } from './boyWalkController';
import type { ObjectBounds } from './events';

// Each click-to-walk takes a new sequence number; a walk that completes after a later click or a cancel does nothing.
export interface BoyWalkSession {
  seq: number;
}

// The scene as the boy walk needs it from BootScene: the boy and session, plus the walk flag and the arrival controller.
export interface BoyWalkHost extends BoyWalkScene {
  walking: boolean;
  readonly boyWalk: BoyWalkController;
}

export function boyX(scene: BoyWalkScene): number {
  return scene.boy.x;
}

export function boyFacing(scene: BoyWalkScene): WalkFacing {
  return scene.boy.facing;
}

export function boyWalkTo(scene: BoyWalkScene, toX: number, onArrive: () => void): void {
  scene.boy.walkTo(toX, onArrive);
}

// Steps the boy toward the pending walk's target at WALK_SPEED, never past it. Arrival is reported by the controller.
export function boyWalkUpdate(scene: BoyWalkScene, dtMs: number): void {
  scene.boy.x = stepBoyWalkX(scene.boy.x, getPendingWalk(scene)?.x ?? scene.boy.x, dtMs / 1000);
}

export function boyWalkSelect(scene: BoyWalkScene, id: string, bounds: ObjectBounds): void {
  selectPendingWalk(scene, id, bounds);
}

// A replaced target overwrites the id through select, so the abandoned id never reports.
export function boyWalkSetTarget(scene: BoyWalkHost, x: number): void {
  setPendingWalkX(scene, x);
  scene.boyWalk.setTarget(getPendingWalk(scene)?.id ?? '', x);
  scene.walking = true;
}

// Finishes the walk for an arrived object. Returns its pending target only while id is still the pending one,
// so a stale or repeated arrival does nothing; the target is cleared so the arrival runs once.
export function takeBoyArrival(scene: BoyWalkHost, id: string): PendingWalkTarget | undefined {
  const pending = getPendingWalk(scene);
  if (!pending || pending.id !== id) return undefined;
  scene.walking = false;
  clearPendingWalk(scene);
  return pending;
}
