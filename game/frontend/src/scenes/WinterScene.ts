import Phaser from 'phaser';
import boyIdleData from '../art/winter-boy-idle.json';
import winterUrl from '../art/winter-scene.webp';
import snowmanUrl from '../art/winter-snowman.png';
import snowmanSpotUrl from '../art/winter-snowman-spot.png';
import { isDoorTap, isInRect } from '../room/doorHitArea';
import { winterRoom } from '../room/rooms/winterRoom';
import type { GameState } from '../room/gameState';
import { buildGrid, CELL_SIZE, createWalkController, directionForKey, type Direction, type WalkController } from '../room/walkController';
import { nearestFreeCell } from '../room/pathfinding';
import { tapToWorld } from '../room/tapToWorld';
import type { BlockedArea, Point, RoomObject } from '../room/types';
import { getSceneSize, SCENE_H, SCENE_W } from '../ui/sceneScale';
import { createExitLabel, exitLabelAt, type ExitLabel } from '../ui/exitLabels';
import {
  createWinterAnimations,
  createWinterBoyAnimations,
  loadWinterAnimationSheets,
  loadWinterBoySheets,
  WINTER_BOY_IDLE_KEY,
  WINTER_BOY_WALK_KEY,
} from './winterAnimations';

export const WINTER_SCENE_KEY = 'winter';
export const WINTER_HOOKS_KEY = 'winterHooks';
/** Registry key of the shared game state: the boy's saved position on the winter screen. */
export const WINTER_STATE_KEY = 'gameState';

export interface WinterHooks {
  /** The boy stands at the cottage door after it was tapped: the room is shown again. */
  onDoorTap?(): void;
  /** The boy stands at the winter gate after it was tapped: the village shows. */
  onGateTap?(): void;
  /** The boy stands at a prop (tree, snowman, presents) after it was tapped: its line goes in the dialogue panel. */
  onInspect?(line: string): void;
  /** The boy stands at the snowman spot after it was tapped: the carrot builds the snowman there, if he has one. */
  onSnowmanSpot?(): void;
}

/** The snowman spot is the winter room's snowman prop: an empty spot until the snowman is built. */
const SNOWMAN_ID = 'snowman';
const SNOWMAN_SPOT_KEY = 'winter-snowman-spot';
const SNOWMAN_KEY = 'winter-snowman';
/** How long the snowman takes to rise from the snow once it is built. */
const SNOWMAN_RISE_MS = 400;

export const WINTER_WIDTH = winterRoom.width;
export const WINTER_HEIGHT = winterRoom.height;
const WALK_SPEED = 60;
/** How close a tap must be to a prop's position to inspect it. */
const INSPECT_RADIUS = 16;
/** The winter garden gate, at the bottom centre of the scene. */
export const WINTER_GATE: Point = { x: 160, y: 170 };
/** The drawn gate's tap zone (x 144-176, y 160-180 in the art): a tap there walks to the gate and fires it. */
const GATE_AREA: BlockedArea = { x: 144, y: 160, width: 32, height: 20 };
const DIRECTION_ORDER = boyIdleData.directions as Direction[];

function isGateTap(point: Point): boolean {
  return isInRect(point, GATE_AREA);
}

type Rect = BlockedArea;

/** Splits rect r around the part overlapping c, leaving the pieces of r outside c. */
function carve(r: Rect, c: Rect): Rect[] {
  if (c.x >= r.x + r.width || c.x + c.width <= r.x || c.y >= r.y + r.height || c.y + c.height <= r.y) return [r];
  const out: Rect[] = [];
  const cx1 = Math.max(r.x, c.x);
  const cx2 = Math.min(r.x + r.width, c.x + c.width);
  const cy1 = Math.max(r.y, c.y);
  const cy2 = Math.min(r.y + r.height, c.y + c.height);
  if (cy1 > r.y) out.push({ x: r.x, y: r.y, width: r.width, height: cy1 - r.y });
  if (cy2 < r.y + r.height) out.push({ x: r.x, y: cy2, width: r.width, height: r.y + r.height - cy2 });
  if (cx1 > r.x) out.push({ x: r.x, y: cy1, width: cx1 - r.x, height: cy2 - cy1 });
  if (cx2 < r.x + r.width) out.push({ x: cx2, y: cy1, width: r.x + r.width - cx2, height: cy2 - cy1 });
  return out;
}

/** The walk room: the cottage door's own cell is walkable so the boy can stand at the door. */
function walkRoom(): typeof winterRoom {
  const door = winterRoom.objects.find((o) => o.id === 'door');
  if (!door) return winterRoom;
  const cell: Rect = {
    x: Math.floor(door.position.x / CELL_SIZE) * CELL_SIZE,
    y: Math.floor(door.position.y / CELL_SIZE) * CELL_SIZE,
    width: CELL_SIZE,
    height: CELL_SIZE,
  };
  return { ...winterRoom, blocked: winterRoom.blocked.flatMap((r) => carve(r, cell)) };
}

const WALK_ROOM = walkRoom();
const PROPS: RoomObject[] = winterRoom.objects.filter((o) => o.id !== 'door');

export class WinterScene extends Phaser.Scene {
  private objects: Phaser.GameObjects.GameObject[] = [];
  private onResize?: () => void;
  private boy?: Phaser.GameObjects.Sprite;
  private walker?: WalkController;
  private reduceMotion = false;
  private shownAnim = '';
  private pendingDoor = false;
  private pendingGate = false;
  private pendingProp: RoomObject | null = null;
  private state?: GameState;
  /** The live name of the door or gate under the pointer or the last tap. */
  private exitLabel?: ExitLabel;
  private snowmanSpot?: Phaser.GameObjects.Image;
  private snowman?: Phaser.GameObjects.Image;
  /** Whether the snowman art is shown, as last drawn. Undefined before the first draw. */
  private snowmanShown?: boolean;

  constructor() {
    super(WINTER_SCENE_KEY);
  }

  preload(): void {
    this.load.image('winter-scene', winterUrl);
    this.load.image(SNOWMAN_SPOT_KEY, snowmanSpotUrl);
    this.load.image(SNOWMAN_KEY, snowmanUrl);
    loadWinterAnimationSheets(this);
    loadWinterBoySheets(this);
  }

  create(): void {
    this.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.objects = [this.add.image(0, 0, 'winter-scene').setOrigin(0, 0)];
    this.objects.push(...createWinterAnimations(this, this.reduceMotion));
    createWinterBoyAnimations(this);

    // The snowman spot and the snowman stand on the snowman prop; the boy is drawn in front of them.
    const snowmanAt = winterRoom.objects.find((o) => o.id === SNOWMAN_ID)?.position ?? { x: 258, y: 122 };
    this.snowmanSpot = this.add.image(snowmanAt.x, snowmanAt.y, SNOWMAN_SPOT_KEY).setOrigin(0.5, 0.5);
    this.snowman = this.add.image(snowmanAt.x, snowmanAt.y, SNOWMAN_KEY).setOrigin(0.5, 1).setVisible(false);
    this.objects.push(this.snowmanSpot, this.snowman);

    // The boy arrives at the room's spawn, or where he was saved on this screen (a reload).
    const shared = this.game?.registry?.get(WINTER_STATE_KEY) as GameState | undefined;
    this.state = shared;
    this.snowmanShown = undefined;
    this.syncSnowman(false);
    const spawn = winterRoom.spawn ?? { x: 160, y: 150 };
    // The winter screen is the walkable garden screen of the winter world: the saved spot is on 'garden'.
    const start = shared?.screen === 'garden' && shared.position ? { ...shared.position } : { ...spawn };
    const walker = createWalkController({ room: WALK_ROOM, start });
    this.walker = walker;
    const boy = this.add.sprite(walker.position.x, walker.position.y, WINTER_BOY_IDLE_KEY, 0).setOrigin(0.5, 1);
    this.objects.push(boy);
    this.boy = boy;
    this.pendingDoor = false;
    this.pendingGate = false;
    this.pendingProp = null;
    this.shownAnim = '';
    this.showAnimation();

    const onPointer = (pointer: Phaser.Input.Pointer) => {
      const point = tapToWorld(
        { clientX: pointer.worldX, clientY: pointer.worldY },
        { left: 0, top: 0, width: WINTER_WIDTH, height: WINTER_HEIGHT },
        winterRoom,
      );
      if (point) this.handleTap(point);
    };
    const onMove = (pointer: Phaser.Input.Pointer) => {
      const point = tapToWorld({ clientX: pointer.worldX, clientY: pointer.worldY }, { left: 0, top: 0, width: WINTER_WIDTH, height: WINTER_HEIGHT }, winterRoom);
      this.exitLabel?.show(point ? exitLabelAt('winter', point) : null);
    };
    const parent = this.game?.canvas?.parentElement;
    this.exitLabel = parent ? createExitLabel(parent) : undefined;
    this.exitLabel?.show(null);
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const dir = directionForKey(event.key);
      if (!dir || !this.boy || !this.walker) return;
      event.preventDefault();
      const p = this.walker.position;
      if (this.boy.x !== p.x || this.boy.y !== p.y) return;
      this.pendingDoor = false;
      this.pendingGate = false;
      this.pendingProp = null;
      this.walker.step(dir);
    };
    this.input?.on('pointerdown', onPointer);
    this.input?.on('pointermove', onMove);
    this.input?.keyboard?.on('keydown', onKey);

    this.onResize = () => {
      this.scale.updateBounds();
      this.fit();
    };
    this.scale.on(Phaser.Scale.Events.RESIZE, this.onResize);
    this.fit();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input?.off('pointerdown', onPointer);
      this.input?.off('pointermove', onMove);
      this.input?.keyboard?.off('keydown', onKey);
      this.exitLabel?.destroy();
      this.exitLabel = undefined;
      if (this.onResize) this.scale.off(Phaser.Scale.Events.RESIZE, this.onResize);
      this.onResize = undefined;
      this.boy = undefined;
      this.walker = undefined;
      this.state = undefined;
      this.snowmanSpot = undefined;
      this.snowman = undefined;
      this.snowmanShown = undefined;
      this.pendingDoor = false;
      this.pendingGate = false;
      this.pendingProp = null;
      for (const o of this.objects) {
        (o as Phaser.GameObjects.Sprite).anims?.stop?.();
        o.destroy();
      }
      this.objects = [];
    });
  }

  update(_time: number, delta: number): void {
    const boy = this.boy;
    const walker = this.walker;
    if (!boy || !walker) return;
    let budget = this.reduceMotion ? Infinity : (WALK_SPEED * delta) / 1000;
    for (let guard = 0; guard < 1000; guard++) {
      const target = walker.position;
      const dx = target.x - boy.x;
      const dy = target.y - boy.y;
      const dist = Math.hypot(dx, dy);
      if (dist > budget) {
        boy.x += (dx / dist) * budget;
        boy.y += (dy / dist) * budget;
        break;
      }
      boy.x = target.x;
      boy.y = target.y;
      budget -= dist;
      if (walker.state !== 'walking') break;
      walker.advance();
    }
    // Once the boy has arrived and stands still, his spot on the winter screen is kept in the shared state.
    if (this.state && walker.state === 'idle' && boy.x === walker.position.x && boy.y === walker.position.y) {
      this.state.position = { x: boy.x, y: boy.y };
      this.state.facing = walker.facing;
    }
    this.showAnimation();
    this.syncSnowman(true);

    // A pending gate, door or prop fires once the boy has arrived and stands still.
    if (walker.state !== 'idle' || boy.x !== walker.position.x || boy.y !== walker.position.y) return;
    const hooks = this.game.registry.get(WINTER_HOOKS_KEY) as WinterHooks | undefined;
    if (this.pendingGate) {
      this.pendingGate = false;
      hooks?.onGateTap?.();
    } else if (this.pendingDoor) {
      this.pendingDoor = false;
      hooks?.onDoorTap?.();
    } else if (this.pendingProp) {
      const prop = this.pendingProp;
      this.pendingProp = null;
      hooks?.onInspect?.(prop.inspect);
      if (prop.id === SNOWMAN_ID) hooks?.onSnowmanSpot?.();
    }
  }

  /**
   * Shows the snowman once the state says it is built, and the empty spot until then. The snowman
   * rises from the snow when it first appears (unless the player prefers reduced motion).
   */
  private syncSnowman(animate: boolean): void {
    const spot = this.snowmanSpot;
    const snowman = this.snowman;
    if (!spot || !snowman) return;
    const built = this.state?.snowmanBuilt === true;
    if (built === this.snowmanShown) return;
    this.snowmanShown = built;
    spot.setVisible(!built);
    snowman.setVisible(built);
    if (built && animate && !this.reduceMotion) {
      snowman.setScale(1, 0.2);
      this.tweens.add({ targets: snowman, scaleY: 1, duration: SNOWMAN_RISE_MS, ease: 'Back.easeOut' });
    }
  }

  private handleTap(point: Point): void {
    const walker = this.walker;
    if (!walker) return;
    this.exitLabel?.show(exitLabelAt('winter', point));
    this.pendingDoor = false;
    this.pendingGate = false;
    this.pendingProp = null;
    if (isGateTap(point)) {
      this.pendingGate = true;
      this.walkNear(WINTER_GATE);
      return;
    }
    const door = winterRoom.objects.find((o) => o.id === 'door');
    if (door && isDoorTap(point, door.position)) {
      this.pendingDoor = true;
      if (!walker.tapTo({ x: door.position.x, y: door.position.y })) walker.cancel();
      return;
    }
    const prop = PROPS.find((o) => Math.hypot(o.position.x - point.x, o.position.y - point.y) <= INSPECT_RADIUS);
    if (prop) {
      this.pendingProp = prop;
      this.walkNear(prop.position);
      return;
    }
    this.walkNear(point);
  }

  /** Walks to the nearest free cell to a point: a prop stands on blocked ground, so the boy goes beside it. */
  private walkNear(point: Point): void {
    const walker = this.walker;
    if (!walker) return;
    const free = nearestFreeCell(buildGrid(WALK_ROOM), {
      x: Math.floor(point.x / CELL_SIZE),
      y: Math.floor(point.y / CELL_SIZE),
    });
    if (!free) {
      walker.cancel();
      return;
    }
    if (!walker.tapTo({ x: free.x * CELL_SIZE + CELL_SIZE / 2, y: free.y * CELL_SIZE + CELL_SIZE / 2 })) walker.cancel();
  }

  private showAnimation(): void {
    const boy = this.boy;
    const walker = this.walker;
    if (!boy || !walker) return;
    const moving = walker.state === 'walking' || boy.x !== walker.position.x || boy.y !== walker.position.y;
    const sheet = moving ? WINTER_BOY_WALK_KEY : WINTER_BOY_IDLE_KEY;
    const key = `${sheet}-${walker.facing}`;
    if (key === this.shownAnim) return;
    this.shownAnim = key;
    if (this.reduceMotion) {
      // reduced motion: the boy holds the still frame of his row, no walk cycle
      const row = Math.max(0, DIRECTION_ORDER.indexOf(walker.facing));
      boy.setTexture(sheet, row * boyIdleData.framesPerDirection);
    } else {
      boy.play(key);
    }
  }

  private fit(): void {
    const { width, height } = this.scale.gameSize;
    const cam = this.cameras.main;
    cam.setZoom(getSceneSize(width, height).width / SCENE_W || 1);
    cam.centerOn(SCENE_W / 2, SCENE_H / 2);
  }
}
