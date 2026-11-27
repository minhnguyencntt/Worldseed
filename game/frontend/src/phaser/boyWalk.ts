import { resolveFacing } from '@game/engine/characterAnimation';
import { walkTargetX } from '@game/engine/walkTarget';
import type { SceneObject } from '@game/entities/SceneObject';
import type { Characters } from './characters';
import type { ObjectBounds } from './events';
import { performObjectAction } from '../runtime/objectActions';

// The pending walk target: the clicked object id and its canvas bounds, plus the walk target x.
export interface PendingWalkTarget {
  id: string | null;
  bounds: ObjectBounds | null;
  x: number;
}

// Keyed by the scene's BoyWalkScene object, so only this module reads or writes a scene's pending target.
const pendingWalkTarget = new WeakMap<BoyWalkScene, PendingWalkTarget>();

// Pending targets whose arrival action already ran in completeWalk.
const actionRanFor = new WeakSet<PendingWalkTarget>();

// True when the arrival action for this pending target already ran, so the caller must not run it again.
export function arrivalActionRan(pending: PendingWalkTarget): boolean {
  return actionRanFor.has(pending);
}

// The pending walk started by startBoyWalk: the object, its action, the target x and the arrival callback, per scene.
// Written only by startBoyWalk, read and cleared only by completeWalk in this module.
interface WalkRecord { objectId: string; actionId: string; targetX: number; onArrive: () => void }
const pendingWalks = new WeakMap<object, WalkRecord>();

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
  pendingWalks.delete(scene);
}

export { withBoySpritePlayHeld, findBoySprite } from './boySprites';

export const WALK_SPEED = 60; // px per second
export const ARRIVAL_PX = 4;

// Returns x moved toward targetX by WALK_SPEED times elapsedSeconds; returns targetX once the rest of the distance fits in one step.
export function stepBoyWalkX(x: number, targetX: number, elapsedSeconds: number): number {
  const delta = WALK_SPEED * elapsedSeconds;
  const remaining = targetX - x;
  return Math.abs(remaining) <= delta ? targetX : x + Math.sign(remaining) * delta;
}

// The boy as the walk needs him: his x and facing, and a walk to a target x that calls back on arrival.
export interface BoyWalkDeps {
  x: number;
  facing: WalkFacing;
  walkTo(toX: number, onArrive: () => void): void;
}

// Finishes a walk record once: its object's action runs first, then onArrive (which plays interact).
function completeWalk(scene: BoyWalkScene, record: WalkRecord): void {
  // Drop only the walk record here: the pending target must survive until onArrive, which
  // BootScene's arrival handler reads. The target is cleared after onArrive returns.
  pendingWalks.delete(scene);
  // Mark the pending target before the action runs, so the scene does not run the action again.
  const pending = pendingWalkTarget.get(scene);
  if (pending) actionRanFor.add(pending);
  performObjectAction(record.objectId, record.actionId);
  record.onArrive();
  clearPendingWalk(scene);
}

// Called by the scene's update when the boy reaches the pending object's x: completes that walk, if it is still pending.
export function arriveWalkAt(scene: BoyWalkScene, id: string): void {
  const record = pendingWalks.get(scene);
  if (!record || record.objectId !== id) return;
  completeWalk(scene, record);
}

// The scene may carry the character layer. BootScene keeps it as a field; some doubles expose it as a getter.
function charactersOf(scene: BoyWalkScene): Characters | null {
  const found = (scene as BoyWalkScene & {
    characters?: Characters | null | (() => Characters | null | undefined);
  }).characters;
  if (typeof found === 'function') return found() ?? null;
  return found ?? null;
}

// chooseWalkAnimation returns idle inside ARRIVAL_PX. A walk still plays walk-left when the target is left, otherwise walk-right.
function walkClipFor(boyX: number, targetX: number, facing: WalkFacing): 'walk-left' | 'walk-right' {
  const clip = chooseWalkAnimation(boyX, targetX, facing);
  if (clip.animation === 'walk-left') return 'walk-left';
  if (clip.animation === 'walk-right') return 'walk-right';
  return targetX < boyX ? 'walk-left' : 'walk-right';
}

// Runs onArrive once when the boy reaches the target object's x; a walk replaced by a later start never calls it.
// Facing is set from the direction of travel before the first step.
// The walk clip plays before walkTo, so it is on screen before the first x change.
// The object's action runs once, on arrival, before onArrive; whichever arrival comes first (the tween or the scene update) completes the walk.
export function startBoyWalk(scene: BoyWalkScene, target: SceneObject, onArrive: () => void): void {
  const targetX = walkTargetX(target.spec);
  const boy = scene.boy;
  const boyX = boy.x;
  const facing = boy.facing;
  charactersOf(scene)?.play('boy', walkClipFor(boyX, targetX, facing));
  boy.facing = resolveFacing(boyX, targetX, facing);
  const actionId = target.spec.actions?.[0]?.id ?? 'inspect';
  const record: WalkRecord = { objectId: target.spec.id, actionId, targetX, onArrive };
  pendingWalks.set(scene, record);
  boy.walkTo(targetX, () => {
    // Only the pending record this walk wrote may run: a later start or a clear makes this arrival a no-op.
    if (pendingWalks.get(scene) !== record) return;
    completeWalk(scene, record);
  });
}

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

// The scene as the boy walk needs it: the boy and the walk session.
export interface BoyWalkScene {
  readonly boy: BoyWalkDeps;
  readonly session: BoyWalkSession;
}

// Moves current toward target by at most WALK_SPEED px per second, never past target.
export function stepWalk(current: number, target: number, deltaMs: number): number {
  return stepBoyWalkX(current, target, deltaMs / 1000);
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
      x = stepBoyWalkX(x, target, dtMs / 1000);
      if (!arrived && Math.abs(target - x) <= ARRIVAL_PX) {
        arrived = true;
        onArrive();
      }
      return x;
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
