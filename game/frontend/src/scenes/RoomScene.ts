import Phaser from 'phaser';
import boyIdleData from '../art/boy/boy-idle.json';
import boyIdleUrl from '../art/boy/boy-idle.webp';
import boyWalkData from '../art/boy/boy-walk.json';
import boyWalkUrl from '../art/boy/boy-walk.webp';
import { boysRoom, doorWalkTarget } from '../room/rooms/boysRoom';
import { buildGrid, CELL_SIZE, createWalkController, directionForKey, type Direction, type WalkController } from '../room/walkController';
import { DEFAULT_SPAWN, loadState, saveState, type GameState } from '../room/gameState';
import { tapToWorld } from '../room/tapToWorld';
import { isFree, type Cell } from '../room/pathfinding';
import { createPotSprout, createRoomAnimations, loadPotSproutSheet, loadRoomAnimationSheets } from './roomAnimations';
import { POT_PLACE, useItem } from '../room/items';
import potUrl from '../../public/art/room/flower-pot.png';
import roomShellUrl from '../art/room/room-shell.webp';
import bedUrl from '../art/room/bed.webp';
import wardrobeUrl from '../art/room/wardrobe.webp';
import shelvesUrl from '../art/room/shelves.webp';
import tableUrl from '../art/room/table.webp';
import doorUrl from '../art/room/door.webp';
import mapUrl from '../art/room/map.webp';
import backpackUrl from '../art/room/backpack.webp';

export const ROOM_SCENE_KEY = 'room';
export interface RoomHooks {
  /** The boy stands next to the tapped object. tapId is the tap that walked him there. */
  onObjectReady?(objectId: string, tapId: number): void;
  /** The boy reached the backpack: open the inventory instead of the action bar. */
  onBackpack?(): void;
  /** The boy reached the door: offer LOOK OUTSIDE / GO OUTSIDE. tapId is the tap that walked him there. */
  onDoorReady?(tapId: number): void;
  /** A new tap starts (an object, the door, the floor or a key). tapId numbers the taps in the order they start. */
  onLeaveObject?(tapId: number): void;
}
export const ROOM_HOOKS_KEY = 'roomHooks';
export const GAME_STATE_KEY = 'gameState';
/** How a visitor request ended. Each request reports exactly one outcome, unless it was cancelled (then none). */
export type VisitorOutcome =
  | { status: 'done'; result: string }
  | { status: 'failed'; reason: 'busy' | 'unknown-object' | 'unreachable' | 'unavailable' };
/** Handle returned for a visitor request. Cancelling after it has finished does nothing. */
export interface VisitorRequest {
  cancel(): void;
}
/** A visitor request in progress: the boy walks to `cell`, then `act` runs once and `report` gets its result. */
interface PendingVisitor {
  objectId: string;
  cell: Cell;
  act: () => string | null;
  report: (outcome: VisitorOutcome) => void;
}
const OBJECT_TAP_RADIUS = 18;
// The flower pot's touch area is a square this many room px from its centre each way (56 px across):
// at phone zoom that is at least 44 CSS px, and the window's circle stays clear of it.
const POT_TAP_HALF = 28;

export const ROOM_WIDTH = 320;
export const ROOM_HEIGHT = 180;

/** Largest whole multiple of the room that fits; below 1 only when the room cannot fit at 1x. */
export function getRoomZoom(width: number, height: number): number {
  if (!(width > 0) || !(height > 0)) return 1;
  const fit = Math.min(width / ROOM_WIDTH, height / ROOM_HEIGHT);
  return fit >= 1 ? Math.floor(fit) : fit;
}

/** Furniture images with their bottom-centre anchor inside the 320x180 room. */
const FURNITURE: { key: string; url: string; x: number; y: number }[] = [
  { key: 'shelves', url: shelvesUrl, x: 60, y: 62 },
  { key: 'map', url: mapUrl, x: 200, y: 48 },
  { key: 'wardrobe', url: wardrobeUrl, x: 270, y: 70 },
  { key: 'bed', url: bedUrl, x: 50, y: 118 },
  { key: 'table', url: tableUrl, x: 240, y: 128 },
  { key: 'backpack', url: backpackUrl, x: 110, y: 160 },
  { key: 'door', url: doorUrl, x: 160, y: 180 },
];

// Fallback spot when no position is saved; must equal the default in gameState.ts. Its sprite (32x48, bottom-centre) stays clear of the bird region (y 44-82).
const BOY_START = DEFAULT_SPAWN;
const WALK_SPEED = 60; // room pixels per second
// How close the boy's cell centre must be to an object's centre to be beside it: the same rule picks the
// cell a walk ends on (spotNextTo) and decides whether a tap needs a walk at all.
const REACH = CELL_SIZE * 3;
const DIRECTION_ORDER = boyIdleData.directions as Direction[];

export class RoomScene extends Phaser.Scene {
  private objects: Phaser.GameObjects.GameObject[] = [];
  private onResize?: () => void;
  private boy?: Phaser.GameObjects.Sprite;
  private walker?: WalkController;
  private reduceMotion = false;
  private shownAnim = '';
  private pendingObject?: string;
  // The tap that started the pending object walk; its arrival callback carries this id.
  private pendingTap = 0;
  // The id of the last tap started in this scene (taps are numbered 1, 2, 3...).
  private tapCount = 0;
  // The boy is walking to the pot to plant the seed from the Backpack; he stays in the room.
  private pendingSeed = false;
  private lastTap?: { at: number; x: number; y: number };
  private state?: GameState;
  private savedSig = '';
  private sprout?: Phaser.GameObjects.Sprite;
  // True once the player has walked the boy in this scene. Until then the walker's default facing
  // is not the boy's facing, so the saved position and facing are neither shown over nor written.
  private moved = false;
  // True while a blocking view covers the room: taps and keys neither walk the boy nor pick objects.
  private inputBlocked = false;
  // True in a visit: taps and keys do nothing, and object actions come from requestObjectAction.
  private visitorMode = false;
  private visitor?: PendingVisitor;

  constructor() {
    super(ROOM_SCENE_KEY);
  }

  /** A blocking view is over the room (or gone): taps and arrow keys are ignored while it is on. */
  setInputBlocked(blocked: boolean): void {
    this.inputBlocked = blocked;
  }

  /**
   * Visitor mode: player taps, keys and the Backpack seed USE are ignored; only requestObjectAction walks the boy.
   * Turning it on drops any pending normal walk; turning it off cancels a pending visitor request silently.
   */
  setVisitorMode(on: boolean): void {
    this.visitorMode = on;
    this.pendingObject = undefined;
    this.pendingSeed = false;
    if (!on) this.dropVisitor();
  }

  /**
   * Walks the boy next to an object, runs `act` once on arrival and reports the outcome once.
   * A second request while one is pending is refused at once with 'busy' and the first one carries on.
   * Failures that happen before the walk (no scene, unknown object, unreachable) are reported at once.
   */
  requestObjectAction(
    objectId: string,
    handlers: { act: () => string | null; report: (outcome: VisitorOutcome) => void },
  ): VisitorRequest {
    const noop: VisitorRequest = { cancel: () => {} };
    const walker = this.walker;
    if (!walker) {
      handlers.report({ status: 'failed', reason: 'unavailable' });
      return noop;
    }
    if (this.visitor) {
      handlers.report({ status: 'failed', reason: 'busy' });
      return noop;
    }
    const obj = boysRoom.objects.find((o) => o.id === objectId);
    if (!obj) {
      handlers.report({ status: 'failed', reason: 'unknown-object' });
      return noop;
    }
    const spot = obj.id === 'door' ? doorWalkTarget(boysRoom) : this.spotNextTo(obj.position);
    if (!spot) {
      handlers.report({ status: 'failed', reason: 'unreachable' });
      return noop;
    }
    const cell: Cell = { x: Math.floor(spot.x / CELL_SIZE), y: Math.floor(spot.y / CELL_SIZE) };
    // tapTo is false when the boy already stands on that cell, or when no walk exists.
    if (!walker.tapTo(spot) && !(walker.cell.x === cell.x && walker.cell.y === cell.y)) {
      walker.cancel();
      handlers.report({ status: 'failed', reason: 'unreachable' });
      return noop;
    }
    const request: PendingVisitor = { objectId, cell, act: handlers.act, report: handlers.report };
    this.visitor = request;
    // On arrival (checked in update) the action runs once; a cancelled request is no longer `this.visitor`.
    return { cancel: () => this.cancelVisitor(request) };
  }

  /** Cancels a visitor request if it is still the pending one: the walk stops and nothing is reported. */
  private cancelVisitor(request: PendingVisitor): void {
    if (this.visitor !== request) return;
    this.dropVisitor();
  }

  private dropVisitor(): void {
    this.visitor = undefined;
    this.walker?.cancel();
  }

  /** The pending visitor request's action runs once when the boy stands on its cell, then its result is reported. */
  private finishVisitor(request: PendingVisitor): void {
    this.visitor = undefined;
    const result = request.act();
    this.persist();
    request.report(result === null ? { status: 'failed', reason: 'unavailable' } : { status: 'done', result });
  }

  preload(): void {
    this.load.image('room-shell', roomShellUrl);
    for (const f of FURNITURE) this.load.image(f.key, f.url);
    this.load.image('flower-pot', potUrl);
    loadRoomAnimationSheets(this);
    loadPotSproutSheet(this);
    this.load.spritesheet('boy-idle', boyIdleUrl, {
      frameWidth: boyIdleData.frameWidth,
      frameHeight: boyIdleData.frameHeight,
    });
    this.load.spritesheet('boy-walk', boyWalkUrl, {
      frameWidth: boyWalkData.frameWidth,
      frameHeight: boyWalkData.frameHeight,
    });
  }

  create(): void {
    this.objects = [];
    this.objects.push(this.add.image(0, 0, 'room-shell').setOrigin(0, 0));
    for (const f of FURNITURE) {
      this.objects.push(this.add.image(f.x, f.y, f.key).setOrigin(0.5, 1));
    }

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.objects.push(...createRoomAnimations(this, reduce));

    const pot = boysRoom.objects.find((o) => o.id === 'pot')!;
    this.objects.push(this.add.image(pot.position.x, pot.position.y, 'flower-pot').setOrigin(0.5, 0.5));

    const shared = this.game?.registry?.get(GAME_STATE_KEY) as GameState | undefined;
    const state = shared ?? loadState();
    this.state = state;
    this.savedSig = this.signature(state);
    this.moved = false;
    this.sprout = undefined;
    if (state.pot === 'planted') this.showSprout(reduce);
    const start = state.position ? { x: state.position.x, y: state.position.y } : { ...BOY_START };
    const boy = this.add.sprite(start.x, start.y, 'boy-idle', 0).setOrigin(0.5, 1);
    this.objects.push(boy);

    this.boy = boy;
    this.walker = createWalkController({ room: boysRoom, start });
    const kinds = [
      { kind: 'idle', sheet: 'boy-idle', data: boyIdleData },
      { kind: 'walk', sheet: 'boy-walk', data: boyWalkData },
    ];
    for (const { kind, sheet, data } of kinds) {
      DIRECTION_ORDER.forEach((dir, row) => {
        const key = `boy-${kind}-${dir}`;
        if (this.anims.exists(key)) return;
        this.anims.create({
          key,
          frames: this.anims.generateFrameNumbers(sheet, {
            start: row * data.framesPerDirection,
            end: row * data.framesPerDirection + data.framesPerDirection - 1,
          }),
          frameRate: data.fps,
          repeat: -1,
        });
      });
    }
    this.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.shownAnim = '';
    this.showAnimation();

    const onPointer = (pointer: Phaser.Input.Pointer) => {
      if (this.inputBlocked || this.visitorMode) return;
      // The page layout can shift (dialogue growing, controls appearing) between two frames:
      // re-measure the canvas now so this tap maps to the room point under the finger.
      this.scale.updateBounds();
      const ev = pointer.event as MouseEvent | TouchEvent | undefined;
      const src = ev && 'changedTouches' in ev && ev.changedTouches?.length ? ev.changedTouches[0] : (ev as MouseEvent | undefined);
      const canvas = this.game.canvas;
      // Current canvas rectangle on every event; the room sits centred in it at camera zoom.
      const r = canvas?.getBoundingClientRect();
      let point: { x: number; y: number } | null;
      if (src && Number.isFinite(src.clientX) && r) {
        // The canvas is drawn contained in its box: the CSS scale is limited by the box height too.
        const css = Math.min(r.width / this.scale.gameSize.width, r.height / this.scale.gameSize.height);
        const zoom = this.cameras.main.zoom * css;
        const roomRect = {
          left: r.left + (r.width - ROOM_WIDTH * zoom) / 2,
          top: r.top + (r.height - ROOM_HEIGHT * zoom) / 2,
          width: ROOM_WIDTH * zoom,
          height: ROOM_HEIGHT * zoom,
        };
        point = tapToWorld({ clientX: src.clientX, clientY: src.clientY }, roomRect, boysRoom);
      } else {
        // No client coordinates (synthetic pointer): Phaser's own world point, mapped 1:1.
        point = tapToWorld(
          { clientX: pointer.worldX, clientY: pointer.worldY },
          { left: 0, top: 0, width: boysRoom.width, height: boysRoom.height },
          boysRoom,
        );
      }
      if (!point) return;
      // One touch can reach us as several pointer events: one tap starts exactly one walk.
      const now = performance.now();
      const last = this.lastTap;
      // Only a few ms apart counts as the same touch; a real second tap is never dropped.
      if (last && now - last.at < 40 && Math.hypot(last.x - pointer.x, last.y - pointer.y) < 8) return;
      this.lastTap = { at: now, x: pointer.x, y: pointer.y };
      this.handleTap(point);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (this.inputBlocked || this.visitorMode) return;
      const dir = directionForKey(event.key);
      if (!dir) return;
      event.preventDefault();
      const boy = this.boy;
      const walker = this.walker;
      if (!boy || !walker) return;
      // One step per press: ignore keys while the sprite is still gliding to its cell.
      const p = walker.position;
      if (boy.x !== p.x || boy.y !== p.y) return;
      this.pendingObject = undefined;
      this.pendingSeed = false;
      this.hooks()?.onLeaveObject?.(this.startTap());
      walker.step(dir);
    };
    this.input?.on('pointerdown', onPointer);
    this.input?.keyboard?.on('keydown', onKey);

    this.onResize = () => {
      this.scale.updateBounds();
      this.fit();
    };
    this.scale.on(Phaser.Scale.Events.RESIZE, this.onResize);
    this.fit();

    const cleanup = () => {
      this.input?.off('pointerdown', onPointer);
      this.input?.keyboard?.off('keydown', onKey);
      this.boy = undefined;
      this.state = undefined;
      this.walker = undefined;
      this.pendingObject = undefined;
      this.pendingSeed = false;
      // A pending visitor request dies with the scene: no action or report after shutdown.
      this.visitor = undefined;
      this.lastTap = undefined;
      if (this.onResize) this.scale.off(Phaser.Scale.Events.RESIZE, this.onResize);
      this.onResize = undefined;
      for (const o of this.objects) o.destroy();
      this.objects = [];
    };
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, cleanup);
  }

  update(_time: number, delta: number): void {
    const boy = this.boy;
    const walker = this.walker;
    if (!boy || !walker) return;
    // A step taken by the player: the walker is walking, or the boy is still gliding to its cell.
    if (walker.state === 'walking' || boy.x !== walker.position.x || boy.y !== walker.position.y) this.moved = true;
    // The page layout can shift under the canvas (dialogue typing, panes) without a window
    // resize; keep Phaser's canvas bounds current so a tap maps to the room point under the finger.
    this.scale.updateBounds();
    let target = walker.position;
    const dx = target.x - boy.x;
    const dy = target.y - boy.y;
    const dist = Math.hypot(dx, dy);
    const stepLen = this.reduceMotion ? Infinity : (WALK_SPEED * delta) / 1000;
    if (dist <= stepLen) {
      boy.x = target.x;
      boy.y = target.y;
      if (walker.state === 'walking') {
        walker.advance();
        // The walker moved on to its next cell: the arrival check below must use it,
        // not the cell the boy just left (else the door opens one cell early).
        target = walker.position;
      }
      this.persist();
    } else {
      boy.x += (dx / dist) * stepLen;
      boy.y += (dy / dist) * stepLen;
    }
    this.showAnimation();
    const visitor = this.visitor;
    if (visitor && walker.state === 'idle' && boy.x === target.x && boy.y === target.y) {
      if (walker.cell.x === visitor.cell.x && walker.cell.y === visitor.cell.y) {
        this.finishVisitor(visitor);
      } else {
        // The walk stopped short of its cell: report it instead of waiting forever.
        this.visitor = undefined;
        visitor.report({ status: 'failed', reason: 'unreachable' });
      }
      return;
    }
    if (this.pendingSeed && walker.state === 'idle' && boy.x === target.x && boy.y === target.y) {
      this.pendingSeed = false;
      this.plantInPot();
    }
    if (this.pendingObject && walker.state === 'idle' && boy.x === target.x && boy.y === target.y) {
      const id = this.pendingObject;
      const tapId = this.pendingTap;
      this.pendingObject = undefined;
      if (id === 'door') {
        this.hooks()?.onDoorReady?.(tapId);
        return;
      }
      if (id === 'pot') this.plantInPot();
      this.hooks()?.onObjectReady?.(id, tapId);
    }
  }

  /**
   * USE on the seed from the Backpack: the boy walks next to the pot and the seed goes in on arrival.
   * He stays in the room. Does nothing when the pot is planted or no seed is held.
   */
  useSeedAtPot(): void {
    const walker = this.walker;
    const state = this.state;
    if (this.visitorMode) return;
    if (!walker || !state || state.pot !== 'empty' || !state.inventory.some((i) => i.id === 'seed')) return;
    const pot = boysRoom.objects.find((o) => o.id === 'pot')!;
    const spot = this.spotNextTo(pot.position);
    if (!spot) return;
    this.pendingObject = undefined;
    this.hooks()?.onLeaveObject?.(this.startTap());
    this.pendingSeed = true;
    if (!walker.tapTo(spot)) walker.cancel();
  }

  /** The boy reached the pot: a held seed goes in it, and the sprout shows in the pot. */
  private plantInPot(): void {
    const state = this.state;
    if (!state || !useItem(state, 'seed', POT_PLACE).used) return;
    this.persist();
    this.showSprout(this.reduceMotion);
  }

  /** Adds the sprout in the pot, once. */
  private showSprout(reduce: boolean): void {
    if (this.sprout) return;
    const pot = boysRoom.objects.find((o) => o.id === 'pot')!;
    this.sprout = createPotSprout(this, pot.position.x, pot.position.y, reduce);
    this.objects.push(this.sprout);
  }

  private signature(s: GameState): string {
    return `${s.position.x},${s.position.y},${s.facing}|${s.looted.size}|${s.inventory.length}|${s.journal.length}`;
  }

  /** Save whenever position, loot, inventory or journal changed since the last save. */
  private persist(): void {
    // A visit runs on a temporary game: its changes never reach the player's saved game.
    if (this.visitorMode) return;
    const boy = this.boy;
    const state = this.state;
    if (!boy || !state) return;
    if (this.moved && this.walker?.state === 'idle') {
      state.position = { x: boy.x, y: boy.y };
      state.facing = this.walker.facing;
    }
    const sig = this.signature(state);
    if (sig === this.savedSig) return;
    this.savedSig = sig;
    saveState(state);
  }

  private hooks(): RoomHooks | undefined {
    return this.game.registry.get(ROOM_HOOKS_KEY) as RoomHooks | undefined;
  }

  /** A new tap starts: numbers it and returns its id for the hooks it reports to. */
  private startTap(): number {
    this.tapCount += 1;
    return this.tapCount;
  }

  /** Tap on an object: walk next to it, then report it. Any other tap walks and closes the controls. */
  private handleTap(point: { x: number; y: number }): void {
    const walker = this.walker;
    if (!walker) return;
    const tapId = this.startTap();
    let best: { id: string; d: number; x: number; y: number } | undefined;
    for (const o of boysRoom.objects) {
      const dx = point.x - o.position.x;
      const dy = point.y - o.position.y;
      const d = Math.hypot(dx, dy);
      const inside = o.id === 'pot' ? Math.max(Math.abs(dx), Math.abs(dy)) <= POT_TAP_HALF : d <= OBJECT_TAP_RADIUS;
      if (inside && (!best || d < best.d)) best = { id: o.id, d, x: o.position.x, y: o.position.y };
    }
    this.pendingObject = undefined;
    this.pendingSeed = false;
    if (!best) {
      this.hooks()?.onLeaveObject?.(tapId);
      walker.tapTo(point);
      return;
    }
    this.hooks()?.onLeaveObject?.(tapId);
    // Already standing beside the object (and not walking on): its line and actions show without a walk.
    const beside = Math.hypot(walker.position.x - best.x, walker.position.y - best.y) <= REACH;
    if (best.id !== 'door' && walker.state === 'idle' && beside) {
      this.pendingObject = best.id;
      this.pendingTap = tapId;
      walker.cancel();
      return;
    }
    const spot = best.id === 'door' ? doorWalkTarget(boysRoom) : this.spotNextTo(best);
    const moving = spot ? walker.tapTo(spot) : false;
    this.pendingObject = best.id;
    this.pendingTap = tapId;
    // Already standing there (or unreachable): controls show right away on the next update.
    if (!moving) walker.cancel();
  }

  /** Free cell centre closest to the object, preferring the one the boy can reach by the shortest walk. */
  private spotNextTo(o: { x: number; y: number }): { x: number; y: number } | undefined {
    const walker = this.walker;
    if (!walker) return undefined;
    const grid = buildGrid(boysRoom);
    const here = walker.cell;
    let best: { x: number; y: number; score: number } | undefined;
    for (let cy = 0; cy < grid.rows; cy++) {
      for (let cx = 0; cx < grid.cols; cx++) {
        if (!isFree(grid, { x: cx, y: cy })) continue;
        const px = cx * CELL_SIZE + CELL_SIZE / 2;
        const py = cy * CELL_SIZE + CELL_SIZE / 2;
        const near = Math.hypot(px - o.x, py - o.y);
        if (near > REACH) continue;
        const score = near * 2 + Math.hypot(cx - here.x, cy - here.y) * 0.1;
        if (!best || score < best.score) best = { x: px, y: py, score };
      }
    }
    return best;
  }

  /** Sprite is moving while it is not on its cell or the controller is walking. */
  private showAnimation(): void {
    const boy = this.boy;
    const walker = this.walker;
    if (!boy || !walker) return;
    const moving = walker.state === 'walking' || boy.x !== walker.position.x || boy.y !== walker.position.y;
    const facing = this.moved || !this.state ? walker.facing : this.state.facing;
    const kind = moving ? 'walk' : 'idle';
    const key = `boy-${kind}-${facing}`;
    if (key === this.shownAnim) return;
    this.shownAnim = key;
    if (this.reduceMotion) {
      const row = Math.max(0, DIRECTION_ORDER.indexOf(facing));
      boy.setTexture(`boy-${kind}`, row * boyIdleData.framesPerDirection);
    } else {
      boy.play(key);
    }
  }

  /** Integer-zoom the room and centre it in the canvas. */
  private fit(): void {
    const { width, height } = this.scale.gameSize;
    const cam = this.cameras.main;
    cam.setZoom(getRoomZoom(width, height));
    cam.centerOn(ROOM_WIDTH / 2, ROOM_HEIGHT / 2);
  }
}
