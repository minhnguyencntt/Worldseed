import { resolveFacing } from '@game/engine/characterAnimation';
import type { SceneObject } from '@game/entities/SceneObject';
import type { Characters } from './characters';
import { phaserToReact, type ObjectBounds } from './events';
import { setInteractHold } from './boySprites';
import { applyBoyDepth } from './depthSort';
import { notifySession } from '../runtime/sessionAutosave';
import { useSessionStore } from '../store/sessionStore';
import { createStepper, type Stepper } from './stepSounds';
import { ROOM_W, FLOOR_TOP_Y, FLOOR_BOTTOM_Y, ROOM_OBJECT_SIZES, spriteBounds, baseY, type Box } from '../layout/roomLayout';

// The pending walk target: the clicked object id and its canvas bounds, plus the walk target x and feet y.
export interface PendingWalkTarget {
  id: string | null;
  bounds: ObjectBounds | null;
  x: number;
  y?: number;
}

// Keyed by the scene's BoyWalkScene object, so only this module reads or writes a scene's pending target.
const pendingWalkTarget = new WeakMap<BoyWalkScene, PendingWalkTarget>();

// Steppers for scenes that were built without one: one real stepper per scene, kept for the scene's life.
const fallbackSteppers = new WeakMap<object, Stepper>();

function stepperOf(scene: BoyWalkScene): Stepper {
  if (scene.stepper) return scene.stepper;
  let s = fallbackSteppers.get(scene);
  if (!s) {
    s = createStepper();
    fallbackSteppers.set(scene, s);
  }
  return s;
}

// seq is the scene session's sequence number when the walk started; cancelBoyWalk bumps the session, which makes the walk stale.
// arriveFacing is set for an object walk: the facing the boy takes on arrival, turned toward the object.
// targetY is the feet y a numeric walk ends on; undefined for an object walk, which keeps its y.
interface WalkRecord { objectId: string | null; targetX: number; targetY?: number; onArrive: () => void; seq: number; arriveFacing?: WalkFacing }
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

export function setPendingWalkX(scene: BoyWalkScene, x: number, y?: number): void {
  const pending = pendingOf(scene);
  pending.x = x;
  if (y !== undefined) pending.y = clampFloorY(y);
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
// The walkable floor's x range: the room spans the 480px canvas.
export const FLOOR_MIN_X = 0;
export const FLOOR_MAX_X = ROOM_W;
export const clampFloorX = (x: number): number => Math.min(FLOOR_MAX_X, Math.max(FLOOR_MIN_X, x));
// The walkable feet y band, from the roomLayout floor band.
export const FLOOR_MIN_Y = FLOOR_TOP_Y;
export const FLOOR_MAX_Y = FLOOR_BOTTOM_Y;
export const clampFloorY = (y: number): number => Math.min(Math.max(y, FLOOR_MIN_Y), FLOOR_MAX_Y);
// The nearest floor point to (x, y): x clamped to the walkable range, y clamped to the floor band. Null when x or y is not finite.
export function nearestFloorPoint(x: number, y: number): { x: number; y: number } | null {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x: clampFloorX(x), y: clampFloorY(y) };
}
// The gap between an object's click area and the boy's side stop.
export const SIDE_GAP_PX = 6;

// The object's click area: the sprite bounds the InputLayer hit zone uses (spriteBounds from roomLayout).
function objectBoxOf(object: SceneObject): Box {
  const spec = object.spec;
  const size = ROOM_OBJECT_SIZES[spec.asset] ?? { width: 0, height: 0 };
  return spriteBounds(spec.position ?? { x: NaN, y: NaN }, { x: 0, y: 0 }, spec.scale, size);
}

// The click area's left and right edges. When the sprite box is not finite (no asset, scale or position), falls back to interactionBounds, else a zero-width area at the position x.
function objectAreaOf(object: SceneObject): { left: number; right: number } {
  const b = objectBoxOf(object);
  if (Number.isFinite(b.x) && Number.isFinite(b.width)) return { left: b.x, right: b.x + b.width };
  const spec = object.spec;
  const ib = spec.interactionBounds;
  if (ib) return { left: ib.x, right: ib.x + ib.width };
  const x = spec.position?.x ?? 0;
  return { left: x, right: x };
}

// The side stop for an object walk: SIDE_GAP_PX outside the click area's edge nearest the boy (boy.x at or left of the centre stops on the left).
export function sideStopX(object: SceneObject, boyX: number): number {
  const area = objectAreaOf(object);
  const nearLeft = boyX <= (area.left + area.right) / 2;
  return nearLeft ? area.left - SIDE_GAP_PX : area.right + SIDE_GAP_PX;
}

// Returns x moved toward targetX by WALK_SPEED_PX_PER_S times elapsedSeconds; returns targetX once the rest of the distance fits in one step.
export function stepBoyWalkX(x: number, targetX: number, elapsedSeconds: number): number {
  const remaining = Math.abs(targetX - x);
  const step = WALK_SPEED_PX_PER_S * elapsedSeconds;
  if (step >= remaining) return targetX;
  return x + Math.sign(targetX - x) * step;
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
  // Every call moves at most one step.
  const remainingDxBeforeStep = Math.abs(record.targetX - boy.x);
  const prevX = boy.x;
  boy.x = stepBoyWalkX(boy.x, record.targetX, dtSeconds);
  // Feet y moves the same fraction of its remaining distance as x moved of its remaining distance, so both arrive together.
  if (record.targetY !== undefined) {
    if (boy.x === record.targetX) {
      writeBoyY(scene, record.targetY);
    } else if (remainingDxBeforeStep > 0) {
      const yNow = boy.y ?? record.targetY;
      writeBoyY(scene, yNow + ((record.targetY - yNow) * Math.abs(boy.x - prevX)) / remainingDxBeforeStep);
    }
  }
  // Floor walk: exact stop only, so the last step is never longer than WALK_SPEED_PX_PER_S * dt. Object walk: within ARRIVAL_PX after the step (covers dt = 0).
  const arrived = record.objectId === null
    ? boy.x === record.targetX
    : Math.abs(record.targetX - boy.x) <= ARRIVAL_PX;
  // The stepper advances only while the boy is still walking; once he has arrived no step is played. While sound is muted the stepper still advances, and sfx play does nothing.
  if (!arrived) stepperOf(scene).tick(dtSeconds);
  if (pendingWalks.get(scene) !== record || !arrived) return;
  completeWalk(scene, record);
}

// The only feet y write during a walk: sets boy.y and re-applies the boy's depth from it.
function writeBoyY(scene: BoyWalkScene, y: number): void {
  scene.boy.y = y;
  const sprite = (scene as BoyWalkScene & { boySheetSprite?: () => { y: number; setDepth: (d: number) => unknown } | undefined }).boySheetSprite?.();
  if (sprite) applyBoyDepth(sprite);
}

// Places the boy at x without walking; advanceBoyWalk stays the only walk mover.
export function setBoyX(scene: BoyWalkScene, x: number): void {
  scene.boy.x = x;
  // Depth follows feet y; BootScene exposes the sheet sprite used for setDepth.
  const sprite = (scene as BoyWalkScene & { boySheetSprite?: () => { y: number; setDepth: (d: number) => unknown } | undefined }).boySheetSprite?.();
  if (sprite) applyBoyDepth(sprite);
}
// The boy as the walk needs him: his x and facing, and a walk to a target x that calls back on arrival.
export interface BoyWalkDeps {
  x: number;
  // Feet y; a walk to a numeric target moves it inside the floor band.
  y?: number;
  facing: WalkFacing;
  walkTo(toX: number, onArrive: () => void): void;
}

// A walk is stale once cancelBoyWalk has bumped the session after the walk started.
function isStale(scene: BoyWalkScene, record: WalkRecord): boolean {
  return record.seq !== scene.session.seq;
}

// Writes the boy's x and facing to the session store and schedules an autosave.
export function reportBoyPosition(scene: BoyWalkScene): void {
  // Reporting is best effort: a store or autosave failure must never stop the walk from completing.
  try {
    useSessionStore.setState({ boy: { x: scene.boy.x, facing: scene.boy.facing } });
    notifySession();
  } catch {
    // ignore
  }
}

function completeWalk(scene: BoyWalkScene, record: WalkRecord): void {
  // Only the record still pending for this scene completes, and only once: a superseded walk's arrival does nothing.
  if (pendingWalks.get(scene) !== record) return;
  pendingWalks.delete(scene);
  // The walk has arrived: listeners clear their pending state before onArrive sets focus.
  phaserToReact.emit('walkEnd', {});
  stepperOf(scene).stop();
  scene.boy.x = record.targetX;
  if (record.targetY !== undefined) writeBoyY(scene, record.targetY);
  // An object walk ends turned toward the object. A floor walk idles here; an object walk leaves its clip to onArrive (interact, then idle). No object action runs here.
  if (record.arriveFacing) scene.boy.facing = record.arriveFacing;
  if (record.objectId === null) {
    const characters = scene.characters;
    if (characters && typeof characters.play === 'function') characters.play('boy', 'idle');
  }
  reportBoyPosition(scene);
  if (record.objectId === null) {
    record.onArrive();
  } else {
    // An object walk shows idle on arrival only when onArrive played no clip of its own (interact, then idle).
    const characters = scene.characters;
    const original = characters && typeof characters.play === 'function' ? characters.play : null;
    let played = 0;
    if (characters && original) {
      characters.play = ((...args: Parameters<typeof original>) => {
        played++;
        return original.apply(characters, args);
      }) as typeof original;
    }
    try {
      record.onArrive();
    } finally {
      if (characters && original) characters.play = original;
    }
    if (characters && original && played === 0) original.call(characters, 'boy', 'idle');
  }
  clearPendingWalk(scene);
}

// Called by the scene's update when the boy reaches the pending object's x: completes that walk, if it is still pending.
export function arriveWalkAt(scene: BoyWalkScene, id: string): void {
  stepperOf(scene).stop();
  const record = pendingWalks.get(scene);
  if (!record || record.objectId !== id || isStale(scene, record)) return;
  // Arrival ends exactly on the target and shows idle; facing stays as set at start. No object action runs here.
  scene.boy.x = record.targetX;
  if (record.arriveFacing) scene.boy.facing = record.arriveFacing;
  scene.characters?.play('boy', 'idle');
  reportBoyPosition(scene);
  phaserToReact.emit('walkEnd', {});
  clearPendingWalk(scene);
}

// Scenes whose startBoyWalk is in progress. boy.walkTo reaches the character layer, whose walkTo calls startBoyWalk again.
const startingWalk = new WeakSet<object>();

// Facing is set and the walk clip is played before walkTo, so the clip is requested before the first boy.x write.
// Arrival runs from advanceBoyWalk, or from walkTo's callback if the caller fires it.
// A numeric target is a world x with no object: arrival calls onArrive only and no object action runs. An object target arrives like a numeric one: arrival runs no object action (the ObjectOverlay button is the only caller).
export function startBoyWalk(scene: BoyWalkScene, target: SceneObject | number, onArrive: () => void, targetY?: number): void {
  // A non-finite numeric target (NaN, Infinity) starts no walk and changes no state.
  if (typeof target === 'number' && !Number.isFinite(target)) return;
  // A call made while this scene's walk is starting is the character layer's echo of that walk: the outer call owns it.
  if (startingWalk.has(scene)) return;
  startingWalk.add(scene);
  try {
    // An object walk stops at its side stop, computed from the boy's x at the start and kept on the floor.
    const targetX = typeof target === 'number' ? target : clampFloorX(sideStopX(target, scene.boy?.x ?? 0));
    // A numeric target within ARRIVAL_PX of the boy's x starts no walk and changes no state; the walk itself ends exactly on the target.
    if (!scene.boy) return;
    if (typeof target === 'number' && Math.abs(targetX - scene.boy.x) <= ARRIVAL_PX) return;
    const boy = scene.boy;
    const boyX = boy.x;
    const facing = boy.facing;
    // A numeric walk with no y given keeps the boy's current y and writes none; with an explicit targetY it ends on that y clamped to the band.
    // An object walk ends on the object's floor line: clampFloorY(baseY of its sprite bounds), or none when that is not finite.
    const objectFeetY = (o: SceneObject): number | undefined => {
      const by = baseY(objectBoxOf(o));
      return Number.isFinite(by) ? clampFloorY(by) : undefined;
    };
    const feetY = typeof target === 'number'
      ? (targetY !== undefined ? clampFloorY(targetY) : undefined)
      : objectFeetY(target);
    boy.facing = resolveFacing(boyX, targetX, facing);
    // A target left of the boy plays walk-left; any other target, including one at his x, plays walk-right.
    // A live walk in the same direction is already playing its clip, so the clip is played only when the direction changes.
    const liveWalk = pendingWalks.get(scene);
    const walkingSameWay = liveWalk !== undefined && !isStale(scene, liveWalk)
      && Math.sign(liveWalk.targetX - boyX) === (targetX < boyX ? -1 : 1);
    const characters = scene.characters;
    if (!walkingSameWay && characters && typeof characters.play === 'function') characters.play('boy', targetX < boyX ? 'walk-left' : 'walk-right');
    const objectId = typeof target === 'number' ? null : target.spec.id;
    // Every start, including one made while a walk is in flight, takes a new sequence number: the earlier walk becomes stale.
    cancelBoyWalk(scene.session);
    // Each start gets its own record: a later start replaces the pending record, so an earlier arrival sees a different record and does nothing.
    // An object walk arrives facing the object: right when stopped left of its click area, left when stopped right of it.
    const arriveFacing: WalkFacing | undefined = typeof target === 'number' ? undefined
      : targetX < objectAreaOf(target).left ? 'right' : 'left';
    const record: WalkRecord = { objectId, targetX, targetY: feetY, onArrive, seq: scene.session.seq, arriveFacing };
    // A cancel stops the steps and resets the alternation through this callback.
    scene.session.stop = (): void => stepperOf(scene).stop();
    // Each walk that actually starts gets its own record; a numeric target within ARRIVAL_PX of the boy never gets here (see the ARRIVAL_PX guard above).
    // The superseded record is dropped first, so its arrival cannot run its first action.
    // A numeric walk has no selected object, so it clears the whole pending target; an object walk keeps the selection its click just made.
    // A floor walk also drops any interact hold left by an earlier object walk, so its arrival shows idle, not interact.
    if (typeof target === 'number') {
      clearPendingWalk(scene);
      setInteractHold(false);
    } else {
      pendingWalks.delete(scene);
      // The pending object target carries its feet y, so the walk's y is readable from the pending target.
      if (feetY !== undefined) pendingOf(scene).y = feetY;
    }
    pendingWalks.set(scene, record);
    // Emitted before walkTo, so an arrival that runs during walkTo comes after the start.
    phaserToReact.emit('walkStart', { id: objectId });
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
  // Set by startBoyWalk: resets the step alternation when a walk is cancelled.
  stop?: () => void;
}

export function createBoyWalkSession(): BoyWalkSession {
  return { seq: 0 };
}

// Takes a sequence number so any walk still in flight becomes stale, and runs the stop callback that stops the steps.
export function cancelBoyWalk(session: BoyWalkSession): void {
  session.seq++;
  phaserToReact.emit('walkEnd', {});
  session.stop?.();
}

// The scene as the boy walk needs it: the boy, the walk session and the footstep stepper.
export interface BoyWalkScene {
  readonly boy: BoyWalkDeps;
  readonly session: BoyWalkSession;
  // Advanced by advanceBoyWalk while a walk is moving; reset on arrival and cancel. A scene without one gets a per-scene fallback.
  readonly stepper?: Stepper;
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
