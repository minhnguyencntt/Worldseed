import Phaser from 'phaser';
import boyIdleData from '../art/winter-boy-idle.json';
import { villageRoom, villageStalls, type VillageStall } from '../room/rooms/villageRoom';
import { isInRect } from '../room/doorHitArea';
import { buildGrid, CELL_SIZE, createWalkController, type Direction, type WalkController } from '../room/walkController';
import { nearestFreeCell } from '../room/pathfinding';
import { tapToWorld } from '../room/tapToWorld';
import type { Point } from '../room/types';
import { getSceneSize, SCENE_H, SCENE_W } from '../ui/sceneScale';
import { createExitLabel, WINTER_GATE_NAME, type ExitLabel } from '../ui/exitLabels';
import {
  createWinterBoyAnimations,
  loadWinterBoySheets,
  WINTER_BOY_IDLE_KEY,
  WINTER_BOY_WALK_KEY,
} from './winterAnimations';
import { createVillageAnimations, loadVillageAnimationSheets } from './villageAnimations';
import { PARCEL_SPOTS, parcelAt, parcelsLeft, type ParcelSpot } from '../room/parcelHitArea';

export const VILLAGE_SCENE_KEY = 'village';
export const VILLAGE_HOOKS_KEY = 'villageHooks';
/** Registry key for the saved count of parcels the boy has picked up on the snow job. */
export const VILLAGE_PARCELS_KEY = 'villageParcels';
const PARCEL_TEXTURE = 'village-parcel';
const PARCEL_SCALE = 0.5;

export interface VillageHooks {
  /** The boy stands at the winter gate after it was tapped: the winter garden shows again. */
  onReturn?(): void;
  /** The boy stands at a shop stall after it was tapped: that stall's shop opens. */
  onStall?(shopId: string): void;
  /** The boy has picked up a parcel: the caller pays and records it. Fires once per pickup. */
  onParcel?(): void;
}

const VILLAGE_WIDTH = villageRoom.width;
const VILLAGE_HEIGHT = villageRoom.height;
const WALK_SPEED = 60;
const GATE = villageRoom.objects.find((o) => o.id === 'winter-gate')!.position;
/** The drawn winter gate's tap zone (x 264-300, y 110-150 in the art). */
const GATE_AREA = { x: 264, y: 110, width: 36, height: 40 };
const GATE_CENTER: Point = { x: GATE_AREA.x + GATE_AREA.width / 2, y: GATE_AREA.y + GATE_AREA.height / 2 };
const DIRECTION_ORDER = boyIdleData.directions as Direction[];
function isGateTap(point: Point): boolean {
  return isInRect(point, GATE_AREA);
}
/** The live name shown for a point: the winter gate's name over the gate, else no label. */
function gateLabelAt(point: Point): string | null {
  return isGateTap(point) ? WINTER_GATE_NAME : null;
}

/** The stall whose tap area holds the point, if any. */
function stallAt(point: Point): VillageStall | undefined {
  return villageStalls.find(
    (s) =>
      point.x >= s.tap.x &&
      point.x <= s.tap.x + s.tap.width &&
      point.y >= s.tap.y &&
      point.y <= s.tap.y + s.tap.height,
  );
}

export class VillageScene extends Phaser.Scene {
  private objects: Phaser.GameObjects.GameObject[] = [];
  private onResize?: () => void;
  private boy?: Phaser.GameObjects.Sprite;
  private walker?: WalkController;
  private reduceMotion = false;
  private shownAnim = '';
  private pendingReturn = false;
  /** The shop of the stall the boy is walking to, null when no stall was tapped. */
  private pendingStall: string | null = null;
  /** The live name of the gate under the pointer or the last tap. */
  private exitLabel?: ExitLabel;
  /** Parcels picked up so far on the snow job: the saved count, then each pickup in this scene. */
  private picked = 0;
  /** The parcel the boy is walking to, null when no parcel was tapped. */
  private pendingParcel: ParcelSpot | null = null;
  /** The drawn parcel sprite of each spot still on the ground, by spot index. */
  private parcelSprites = new Map<number, Phaser.GameObjects.Image>();

  constructor() {
    super(VILLAGE_SCENE_KEY);
  }

  preload(): void {
    this.load.image('village-scene', `${import.meta.env.BASE_URL}art/village/village-scene.webp`);
    this.load.image(PARCEL_TEXTURE, `${import.meta.env.BASE_URL}art/village-parcel.png`);
    loadVillageAnimationSheets(this);
    loadWinterBoySheets(this);
  }

  create(): void {
    this.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.objects = [this.add.image(0, 0, 'village-scene').setOrigin(0, 0)];
    this.objects.push(...createVillageAnimations(this, this.reduceMotion));
    createWinterBoyAnimations(this);

    const saved = this.game.registry.get(VILLAGE_PARCELS_KEY);
    this.picked = typeof saved === 'number' ? saved : 0;
    this.pendingParcel = null;
    this.parcelSprites = new Map();
    for (const spot of parcelsLeft(this.picked)) {
      const parcel = this.add.image(spot.at.x, spot.at.y, PARCEL_TEXTURE).setOrigin(0.5, 1).setScale(PARCEL_SCALE);
      this.objects.push(parcel);
      this.parcelSprites.set(spot.index, parcel);
    }

    // The boy arrives at the village spawn, by the well.
    const spawn = villageRoom.spawn ?? { x: 160, y: 130 };
    const walker = createWalkController({ room: villageRoom, start: { ...spawn } });
    this.walker = walker;
    const boy = this.add.sprite(walker.position.x, walker.position.y, WINTER_BOY_IDLE_KEY, 0).setOrigin(0.5, 1);
    this.objects.push(boy);
    this.boy = boy;
    this.pendingReturn = false;
    this.pendingStall = null;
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
    const onMove = (pointer: Phaser.Input.Pointer) => {
      const point = tapToWorld({ clientX: pointer.worldX, clientY: pointer.worldY }, { left: 0, top: 0, width: VILLAGE_WIDTH, height: VILLAGE_HEIGHT }, villageRoom);
      this.exitLabel?.show(point ? gateLabelAt(point) : null);
    };
    const parent = this.game?.canvas?.parentElement;
    this.exitLabel = parent ? createExitLabel(parent) : undefined;
    // The label names the gate and takes a tap: a tap on it goes to the gate, not to the ground under it.
    const labelEl = parent?.querySelector<HTMLElement>('[data-exit-label]');
    if (labelEl) {
      labelEl.style.pointerEvents = 'auto';
      labelEl.style.touchAction = 'none';
      labelEl.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.handleTap(GATE_CENTER);
      });
    }
    this.exitLabel?.show(null);
    this.input?.on('pointerdown', onPointer);
    this.input?.on('pointermove', onMove);

    this.onResize = () => {
      this.scale.updateBounds();
      this.fit();
    };
    this.scale.on(Phaser.Scale.Events.RESIZE, this.onResize);
    this.fit();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input?.off('pointerdown', onPointer);
      this.input?.off('pointermove', onMove);
      this.exitLabel?.destroy();
      this.exitLabel = undefined;
      if (this.onResize) this.scale.off(Phaser.Scale.Events.RESIZE, this.onResize);
      this.onResize = undefined;
      this.boy = undefined;
      this.walker = undefined;
      this.pendingReturn = false;
      this.pendingStall = null;
      this.pendingParcel = null;
      this.parcelSprites.clear();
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
    if (this.pendingParcel) {
      const spot = this.pendingParcel;
      this.pendingParcel = null;
      this.pickUpParcel(spot);
    } else if (this.pendingReturn) {
      this.pendingReturn = false;
      const hooks = this.game.registry.get(VILLAGE_HOOKS_KEY) as VillageHooks | undefined;
      hooks?.onReturn?.();
    } else if (this.pendingStall) {
      const shopId = this.pendingStall;
      this.pendingStall = null;
      const hooks = this.game.registry.get(VILLAGE_HOOKS_KEY) as VillageHooks | undefined;
      hooks?.onStall?.(shopId);
    }
  }

  private handleTap(point: Point): void {
    const walker = this.walker;
    if (!walker) return;
    this.exitLabel?.show(gateLabelAt(point));
    this.pendingReturn = false;
    this.pendingStall = null;
    this.pendingParcel = null;
    const parcel = parcelAt(point, PARCEL_SPOTS.filter((s) => this.parcelSprites.has(s.index)));
    if (parcel) {
      this.pendingParcel = parcel;
      this.walkNear(parcel.at);
      return;
    }
    if (isGateTap(point)) {
      this.pendingReturn = true;
      this.walkNear(GATE);
      return;
    }
    const stall = stallAt(point);
    if (stall) {
      this.pendingStall = stall.shopId;
      this.walkNear(stall.walk);
      return;
    }
    this.walkNear(point);
  }

  /** The boy has reached a parcel: it leaves the ground and the hook fires once. Nothing is paid here. */
  private pickUpParcel(spot: ParcelSpot): void {
    const sprite = this.parcelSprites.get(spot.index);
    if (!sprite) return;
    this.parcelSprites.delete(spot.index);
    this.objects = this.objects.filter((o) => o !== sprite);
    sprite.destroy();
    this.picked += 1;
    const hooks = this.game.registry.get(VILLAGE_HOOKS_KEY) as VillageHooks | undefined;
    hooks?.onParcel?.();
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
