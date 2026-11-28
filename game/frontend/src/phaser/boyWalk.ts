import { resolveFacing } from '@game/engine/characterAnimation';
import { walkTargetX } from '@game/engine/walkTarget';
import type { SceneObject } from '@game/entities/SceneObject';
import type { Characters } from './characters';
import type { ObjectBounds } from './events';
import { performObjectAction } from '../runtime/objectActions';
import { play } from '../runtime/sfx';
import { notifySession } from '../runtime/sessionAutosave';
import { useSessionStore } from '../store/sessionStore';
import { useUiStore } from '../store/uiStore';
import { createStepper, type Stepper } from './stepSounds';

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

// A numeric walk has no object: its record carries null ids, so arrival runs no object action.
// seq is the scene session's sequence number when the walk started; cancelBoyWalk bumps the session, which makes the walk stale.
// walked is the distance covered since the last step sound.
interface WalkRecord { objectId: string | null; actionId: string | null; targetX: number; onArrive: () => void; seq: number; walked: number }
const STEP_DISTANCE_PX = 28;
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

export const WALK_SPEED_PX_PER_S = 60; // px per second
export const ARRIVAL_PX = 4;

// Returns x moved toward targetX by WALK_SPEED_PX_PER_S times elapsedSeconds; returns targetX once the rest of the distance fits in one step.
export function stepBoyWalkX(x: number, targetX: number, elapsedSeconds: number): number {
  const delta = WALK_SPEED_PX_PER_S * elapsedSeconds;
  const remaining = targetX - x;
  return Math.abs(remaining) <= delta ? targetX : x + Math.sign(remaining) * delta;
}

// The only boy.x write during a walk. stepBoyWalkX applies WALK_SPEED_PX_PER_S to elapsed seconds.
export function advanceBoyWalk(scene: BoyWalkScene, dtSeconds: number): void {
  const record = pendingWalks.get(scene);
  if (!record) return;
  if (isStale(scene, record)) {
    pendingWalks.delete(scene);
    return;
  }
  const boy = scene.boy;
  const oldX = boy.x;
  const movingOutsideArrival = Math.abs(record.targetX - oldX) > ARRIVAL_PX;
  boy.x = stepBoyWalkX(oldX, record.targetX, dtSeconds);
  if (movingOutsideArrival) record.walked += Math.abs(boy.x - oldX);
  // No step is requested once the boy has arrived; while sound is muted the step is tracked but not played. The position above moves either way.
  const arrived = Math.abs(record.targetX - boy.x) <= ARRIVAL_PX;
  while (record.walked >= STEP_DISTANCE_PX) {
    record.walked -= STEP_DISTANCE_PX;
    if (!arrived) requestStep(scene.session);
  }
  if (pendingWalks.get(scene) !== record || !arrived) return;
  // The arrival tolerance decides when the walk completes; the boy still ends exactly on the target.
  boy.x = record.targetX;
  completeWalk(scene, record);
}

// One stepper per walk session, created on first use; a session literal without one still works.
const steppers = new WeakMap<BoyWalkSession, Stepper>();
function stepperOf(session: BoyWalkSession): Stepper {
  let stepper = steppers.get(session);
  if (!stepper) {
    stepper = createStepper(play, () => useUiStore.getState().soundEnabled);
    steppers.set(session, stepper);
  }
  return stepper;
}

// Requests the next footstep sound from the session's stepper.
function requestStep(session: BoyWalkSession): void {
  stepperOf(session).step();
}

// Places the boy at x without walking; advanceBoyWalk stays the only walk mover.
export function setBoyX(scene: BoyWalkScene, x: number): void { scene.boy.x = x; }
// The boy as the walk needs him: his x and facing, and a walk to a target x that calls back on arrival.
export interface BoyWalkDeps {
  x: number;
  facing: WalkFacing;
  walkTo(toX: number, onArrive: () => void): void;
}

// A walk is stale once cancelBoyWalk has bumped the session after the walk started.
function isStale(scene: BoyWalkScene, record: WalkRecord): boolean {
  return record.seq !== scene.session.seq;
}

// Writes the boy's x and facing to the session store and schedules an autosave.
export function reportBoyPosition(scene: BoyWalkScene): void {
  useSessionStore.setState({ boy: { x: scene.boy.x, facing: scene.boy.facing } });
  notifySession();
}

function completeWalk(scene: BoyWalkScene, record: WalkRecord): void {
  pendingWalks.delete(scene);
  stepperOf(scene.session).stop();
  reportBoyPosition(scene);
  const pending = pendingOf(scene);
  // An arrival whose action already ran does not run it again; the arrival still completes.
  const alreadyRan = arrivalActionRan(pending);
  actionRanFor.add(pending);
  if (!alreadyRan && record.objectId !== null && record.actionId !== null) performObjectAction(record.objectId, record.actionId);
  record.onArrive();
  clearPendingWalk(scene);
}

// Called by the scene's update when the boy reaches the pending object's x: completes that walk, if it is still pending.
export function arriveWalkAt(scene: BoyWalkScene, id: string): void {
  const record = pendingWalks.get(scene);
  if (!record || record.objectId !== id || isStale(scene, record)) return;
  completeWalk(scene, record);
}

// Scenes whose startBoyWalk is in progress. boy.walkTo reaches the character layer, whose walkTo calls startBoyWalk again.
const startingWalk = new WeakSet<object>();

// Facing is set and the walk clip is played before walkTo, so the clip is requested before the first boy.x write.
// Arrival runs from advanceBoyWalk, or from walkTo's callback if the caller fires it.
// A numeric target is a world x with no object: arrival calls onArrive only, and no object action runs.
export function startBoyWalk(scene: BoyWalkScene, target: SceneObject | number, onArrive: () => void): void {
  // A call made while this scene's walk is starting is the character layer's echo of that walk: the outer call owns it.
  if (startingWalk.has(scene)) return;
  startingWalk.add(scene);
  try {
    const targetX = typeof target === 'number' ? target : walkTargetX(target.spec);
    const boy = scene.boy;
    const boyX = boy.x;
    const facing = boy.facing;
    boy.facing = resolveFacing(boyX, targetX, facing);
    // A target left of the boy plays walk-left; any other target, including one at his x, plays walk-right.
    const characters = scene.characters;
    if (characters && typeof characters.play === 'function') characters.play('boy', targetX < boyX ? 'walk-left' : 'walk-right');
    const objectId = typeof target === 'number' ? null : target.spec.id;
    const actionId = typeof target === 'number' ? null : (target.spec.actions?.[0]?.id ?? 'inspect');
    // Each start gets its own record: a later start replaces the pending record, so an earlier arrival sees a different record and does nothing.
    const record: WalkRecord = { objectId, actionId, targetX, onArrive, seq: scene.session.seq, walked: 0 };
    // The superseded record is dropped first, so its arrival (even one at the boy's own x) cannot run its first action.
    pendingWalks.delete(scene);
    pendingWalks.set(scene, record);
    boy.walkTo(targetX, () => {
      // Only the pending record this walk wrote may run: a later start, a clear or a cancel makes this arrival a no-op.
      if (pendingWalks.get(scene) !== record || isStale(scene, record)) return;
      completeWalk(scene, record);
    });
  } finally {
    startingWalk.delete(scene);
  }
}

// Each click-to-walk takes a new sequence number; a walk that completes after a later click or a cancel does nothing.
export interface BoyWalkSession {
  seq: number;
}

export function createBoyWalkSession(): BoyWalkSession {
  return { seq: 0 };
}

// Takes a sequence number so any walk still in flight becomes stale. The step alternation is not reset here.
export function cancelBoyWalk(session: BoyWalkSession): void {
  session.seq++;
}

// The scene as the boy walk needs it: the boy and the walk session.
export interface BoyWalkScene {
  readonly boy: BoyWalkDeps;
  readonly session: BoyWalkSession;
  // The character layer that plays the walk clip; a scene without one walks with no clip.
  readonly characters?: Pick<Characters, 'play'> | null;
}

// Moves current toward target by at most WALK_SPEED_PX_PER_S px per second, never past target.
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

// Arrival plays interact, then idle once interact completes. Doubles that only expose play keep the older chain.
export function playArrivalInteract(characters: Characters | null): void {
  if (characters && typeof characters.interactThenIdle === 'function') {
    characters.interactThenIdle();
  } else {
    characters?.play('boy', 'interact', () => characters.play('boy', 'idle'));
  }
}
