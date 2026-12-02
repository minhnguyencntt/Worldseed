import Phaser from 'phaser';
import boyIdleData from '../art/winter-boy-idle.json';
import { villageRoom } from '../room/rooms/villageRoom';
import { buildGrid, CELL_SIZE, createWalkController, type Direction, type WalkController } from '../room/walkController';
import { nearestFreeCell } from '../room/pathfinding';
import { tapToWorld } from '../room/tapToWorld';
import type { Point } from '../room/types';
import { getSceneSize, SCENE_H, SCENE_W } from '../ui/sceneScale';
import {
  createWinterBoyAnimations,
  loadWinterBoySheets,
  WINTER_BOY_IDLE_KEY,
  WINTER_BOY_WALK_KEY,
} from './winterAnimations';
import { createVillageAnimations, loadVillageAnimationSheets } from './villageAnimations';

export const VILLAGE_SCENE_KEY = 'village';
export const VILLAGE_HOOKS_KEY = 'villageHooks';

export interface VillageHooks {
  /** The boy stands at the winter gate after it was tapped: the winter garden shows again. */
  onReturn?(): void;
  /** The boy stands at a shop stall after it was tapped: the shop opens. */
  onStall?(): void;
}

const VILLAGE_WIDTH = villageRoom.width;
const VILLAGE_HEIGHT = villageRoom.height;
const WALK_SPEED = 60;
/** How close a tap must be to the winter gate's position to count as a tap on the gate. */
const GATE_RADIUS = 16;
const GATE = villageRoom.objects.find((o) => o.id === 'winter-gate')!.position;
const DIRECTION_ORDER = boyIdleData.directions as Direction[];
/** The two shop cottages on either side of the square are the stalls. */
const STALLS = villageRoom.blocked.filter((r) => r.x > 0 && r.y > 0 && r.y < 100);

function isGateTap(point: Point): boolean {
  return Math.hypot(GATE.x - point.x, GATE.y - point.y) <= GATE_RADIUS;
}

function isStallTap(point: Point): boolean {
  return STALLS.some((r) => point.x >= r.x && point.x <= r.x + r.width && point.y >= r.y && point.y <= r.y + r.height);
}

export class VillageScene extends Phaser.Scene {
  private objects: Phaser.GameObjects.GameObject[] = [];
  private onResize?: () => void;
  private boy?: Phaser.GameObjects.Sprite;
  private walker?: WalkController;
  private reduceMotion = false;
  private shownAnim = '';
  private pendingReturn = false;
  private pendingStall = false;

  constructor() {
    super(VILLAGE_SCENE_KEY);
  }

  preload(): void {
    this.load.image('village-scene', `${import.meta.env.BASE_URL}art/village/village-scene.webp`);
    loadVillageAnimationSheets(this);
    loadWinterBoySheets(this);
  }

  create(): void {
    this.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.objects = [this.add.image(0, 0, 'village-scene').setOrigin(0, 0)];
    this.objects.push(...createVillageAnimations(this, this.reduceMotion));
    createWinterBoyAnimations(this);

    // The boy arrives at the village spawn, by the well.
    const spawn = villageRoom.spawn ?? { x: 160, y: 130 };
    const walker = createWalkController({ room: villageRoom, start: { ...spawn } });
    this.walker = walker;
    const boy = this.add.sprite(walker.position.x, walker.position.y, WINTER_BOY_IDLE_KEY, 0).setOrigin(0.5, 1);
    this.objects.push(boy);
    this.boy = boy;
    this.pendingReturn = false;
    this.pendingStall = false;
    this.shownAnim = '';
    this.showAnimation();

    const onPointer = (pointer: Phaser.Input.Pointer) => {
      const point = tapToWorld(
        { clientX: pointer.worldX, clientY: pointer.worldY },
        { left: 0, top: 0, width: VILLAGE_WIDTH, height: VILLAGE_HEIGHT },
        villageRoom,
      );
      if (point) this.handleTap(point);
    };
    this.input?.on('pointerdown', onPointer);

    this.onResize = () => {
      this.scale.updateBounds();
      this.fit();
    };
    this.scale.on(Phaser.Scale.Events.RESIZE, this.onResize);
    this.fit();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input?.off('pointerdown', onPointer);
      if (this.onResize) this.scale.off(Phaser.Scale.Events.RESIZE, this.onResize);
      this.onResize = undefined;
      this.boy = undefined;
      this.walker = undefined;
      this.pendingReturn = false;
      this.pendingStall = false;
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
    this.showAnimation();

    // The return and the shop fire once the boy has arrived and stands still.
    if (walker.state !== 'idle' || boy.x !== walker.position.x || boy.y !== walker.position.y) return;
    if (this.pendingReturn) {
      this.pendingReturn = false;
      const hooks = this.game.registry.get(VILLAGE_HOOKS_KEY) as VillageHooks | undefined;
      hooks?.onReturn?.();
    } else if (this.pendingStall) {
      this.pendingStall = false;
      const hooks = this.game.registry.get(VILLAGE_HOOKS_KEY) as VillageHooks | undefined;
      hooks?.onStall?.();
    }
  }

  private handleTap(point: Point): void {
    const walker = this.walker;
    if (!walker) return;
    this.pendingReturn = false;
    this.pendingStall = false;
    if (isGateTap(point)) {
      this.pendingReturn = true;
      this.walkNear(GATE);
      return;
    }
    if (isStallTap(point)) {
      this.pendingStall = true;
      this.walkNear(point);
      return;
    }
    this.walkNear(point);
  }

  /** Walks to the nearest free cell to a point: the boy stops beside a house or the well rather than in it. */
  private walkNear(point: Point): void {
    const walker = this.walker;
    if (!walker) return;
    const free = nearestFreeCell(buildGrid(villageRoom), {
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
