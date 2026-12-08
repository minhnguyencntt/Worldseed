import Phaser from 'phaser';
import boyIdleData from '../art/winter-boy-idle.json';
import { forestRoom } from '../room/rooms/forestRoom';
import type { GameState } from '../room/gameState';
import { SEED_BAG_ID } from '../room/items';
import { buildGrid, CELL_SIZE, createWalkController, directionForKey, type Direction, type WalkController } from '../room/walkController';
import { nearestFreeCell } from '../room/pathfinding';
import { tapToWorld } from '../room/tapToWorld';
import { isRangerTap, rangerHitArea } from '../room/rangerHitArea';
import type { Point, RoomObject } from '../room/types';
import { getSceneSize, SCENE_H, SCENE_W } from '../ui/sceneScale';
import { createWinterBoyAnimations, loadWinterBoySheets, WINTER_BOY_IDLE_KEY, WINTER_BOY_WALK_KEY } from './winterAnimations';
import { GARDEN_EFFECTS, GARDEN_NEIGHBOUR_KEY, NEIGHBOUR_STILL_FRAME } from './gardenAnimations';

export const FOREST_SCENE_KEY = 'forest';
export const FOREST_HOOKS_KEY = 'forestHooks';
/** Registry key of the shared game state: the boy's saved position on the forest screen, and the backpack. */
export const FOREST_STATE_KEY = 'gameState';

export interface ForestHooks {
  /** The boy stands at the seed bag after it was tapped: the bag goes into the backpack, once. */
  onTakeSeedBag?(): void;
  /** The boy stands at the fallen lantern after it was tapped: its line goes in the dialogue panel. */
  onInspect?(line: string): void;
  /** The boy stands at the trail after it was tapped: he goes back to the Home Garden. */
  onTrailTap?(): void;
  /** The boy has walked beside the ranger after a tap: fires once, on arrival. */
  onRanger?(): void;
}

/** The ranger: the garden neighbour's sheet (frame size, frame count and rate from its entry), as temporary art. */
const RANGER = GARDEN_EFFECTS.find((e) => e.key === GARDEN_NEIGHBOUR_KEY)!;
/** Where the ranger's feet stand: on the grass left of the path, clear of the trees, rock and the seed bag. */
const RANGER_ANCHOR = { x: 110, y: 100 };
const RANGER_SIZE = { width: RANGER.data.frameWidth, height: RANGER.data.frameHeight };
const RANGER_ANIM_KEY = `${GARDEN_NEIGHBOUR_KEY}-loop`;
/** Forest-green tint over the neighbour's art, so the ranger reads as a different person. */
const RANGER_TINT = 0x8fd67a;

/** Object ids on the forest screen that a tap can act on. */
const BAG_ID = 'seed-bag';
const LANTERN_ID = 'fallen-lantern';
const TRAIL_ID = 'trail';
const BAG_KEY = 'forest-seed-bag';
const LANTERN_KEY = 'forest-fallen-lantern';
const SCENE_KEY = 'forest-scene';
const WALK_SPEED = 60;
/** How close a tap must be to an object's position to act on it. */
const INSPECT_RADIUS = 16;
const DIRECTION_ORDER = boyIdleData.directions as Direction[];

const FOREST_WIDTH = forestRoom.width;
const FOREST_HEIGHT = forestRoom.height;

const objectNamed = (id: string): RoomObject | undefined => forestRoom.objects.find((o) => o.id === id);

/** The forest objects a tap can act on: the seed bag, the lantern and the trail. */
const TAPPABLE: RoomObject[] = [BAG_ID, LANTERN_ID, TRAIL_ID]
  .map((id) => objectNamed(id))
  .filter((o): o is RoomObject => o !== undefined);

/** Loads the ranger's sheet at its frame size (the neighbour's 32x48 art). */
function loadRangerSheet(scene: Phaser.Scene): void {
  scene.load.spritesheet(GARDEN_NEIGHBOUR_KEY, RANGER.url, { frameWidth: RANGER.data.frameWidth, frameHeight: RANGER.data.frameHeight });
}

export class ForestScene extends Phaser.Scene {
  private objects: Phaser.GameObjects.GameObject[] = [];
  private onResize?: () => void;
  private boy?: Phaser.GameObjects.Sprite;
  private walker?: WalkController;
  private reduceMotion = false;
  private shownAnim = '';
  /** The object the boy is walking to, acted on once he arrives and stands still. */
  private pending: RoomObject | null = null;
  private state?: GameState;
  /** The seed bag on the ground; hidden once it is taken. */
  private bag?: Phaser.GameObjects.Image;
  /** Whether the seed bag is already taken, from the backpack on load or from a tap here. */
  private bagTaken = false;
  /** The boy walks beside the ranger after a tap; onRanger fires once he arrives and stands still. */
  private pendingRanger = false;

  constructor() {
    super(FOREST_SCENE_KEY);
  }

  preload(): void {
    const base = import.meta.env.BASE_URL;
    this.load.image(SCENE_KEY, `${base}art/forest/forest-scene.webp`);
    this.load.image(BAG_KEY, `${base}art/forest/seed-bag.webp`);
    this.load.image(LANTERN_KEY, `${base}art/forest/fallen-lantern.webp`);
    loadWinterBoySheets(this);
    loadRangerSheet(this);
  }

  create(): void {
    this.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.objects = [this.add.image(0, 0, SCENE_KEY).setOrigin(0, 0)];
    createWinterBoyAnimations(this);
    // Registers the ranger's sheet too, in case the scene is created without its preload (the loader skips a key already loaded).
    loadRangerSheet(this);
    this.objects.push(this.addRanger());

    const shared = this.game?.registry?.get(FOREST_STATE_KEY) as GameState | undefined;
    this.state = shared;
    // The seed bag is taken once: a save whose backpack holds it shows no bag on the ground.
    this.bagTaken = shared?.inventory.some((i) => i.id === SEED_BAG_ID) ?? false;
    const bagAt = objectNamed(BAG_ID)?.position ?? { x: 130, y: 132 };
    const lanternAt = objectNamed(LANTERN_ID)?.position ?? { x: 200, y: 128 };
    this.bag = undefined;
    if (!this.bagTaken) {
      this.bag = this.add.image(bagAt.x, bagAt.y, BAG_KEY).setOrigin(0.5, 1);
      this.objects.push(this.bag);
    }
    this.objects.push(this.add.image(lanternAt.x, lanternAt.y, LANTERN_KEY).setOrigin(0.5, 1));

    // The boy arrives at the room's spawn, or where he was saved on this screen (a reload).
    const spawn = forestRoom.spawn ?? { x: 160, y: 130 };
    const start = shared?.screen === 'forest' && shared.position ? { ...shared.position } : { ...spawn };
    const walker = createWalkController({ room: forestRoom, start });
    this.walker = walker;
    const boy = this.add.sprite(walker.position.x, walker.position.y, WINTER_BOY_IDLE_KEY, 0).setOrigin(0.5, 1);
    this.objects.push(boy);
    this.boy = boy;
    this.pending = null;
    this.pendingRanger = false;
    this.shownAnim = '';
    this.showAnimation();

    const onPointer = (pointer: Phaser.Input.Pointer) => {
      const point = tapToWorld(
        { clientX: pointer.worldX, clientY: pointer.worldY },
        { left: 0, top: 0, width: FOREST_WIDTH, height: FOREST_HEIGHT },
        forestRoom,
      );
      if (point) this.handleTap(point);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const dir = directionForKey(event.key);
      if (!dir || !this.boy || !this.walker) return;
      event.preventDefault();
      const p = this.walker.position;
      if (this.boy.x !== p.x || this.boy.y !== p.y) return;
      this.pending = null;
      this.pendingRanger = false;
      this.walker.step(dir);
    };
    this.input?.on('pointerdown', onPointer);
    this.input?.keyboard?.on('keydown', onKey);

    this.onResize = () => {
      this.scale.updateBounds();
      this.fit();
    };
    this.scale.on(Phaser.Scale.Events.RESIZE, this.onResize);
    this.fit();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input?.off('pointerdown', onPointer);
      this.input?.keyboard?.off('keydown', onKey);
      if (this.onResize) this.scale.off(Phaser.Scale.Events.RESIZE, this.onResize);
      this.onResize = undefined;
      this.boy = undefined;
      this.walker = undefined;
      this.state = undefined;
      this.bag = undefined;
      this.pending = null;
      this.pendingRanger = false;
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
    // Once the boy has arrived and stands still, his spot on the forest screen is kept in the shared state.
    if (this.state && walker.state === 'idle' && boy.x === walker.position.x && boy.y === walker.position.y) {
      this.state.position = { x: boy.x, y: boy.y };
      this.state.facing = walker.facing;
    }
    this.showAnimation();

    // A pending object acts once the boy has arrived and stands still.
    if (walker.state !== 'idle' || boy.x !== walker.position.x || boy.y !== walker.position.y) return;
    const hooks = this.game.registry.get(FOREST_HOOKS_KEY) as ForestHooks | undefined;
    if (this.pendingRanger) {
      this.pendingRanger = false;
      hooks?.onRanger?.();
      return;
    }
    const pending = this.pending;
    if (!pending) return;
    this.pending = null;
    if (pending.id === BAG_ID) {
      if (this.bagTaken) return;
      this.bagTaken = true;
      this.bag?.setVisible(false);
      hooks?.onTakeSeedBag?.();
    } else if (pending.id === LANTERN_ID) {
      hooks?.onInspect?.(pending.inspect);
    } else if (pending.id === TRAIL_ID) {
      hooks?.onTrailTap?.();
    }
  }

  private handleTap(point: Point): void {
    const walker = this.walker;
    if (!walker) return;
    this.pending = null;
    this.pendingRanger = false;
    // The ranger: the boy walks to the free spot beside him; onRanger follows on arrival.
    if (isRangerTap(point, RANGER_ANCHOR)) {
      this.pendingRanger = this.walkBesideRanger();
      return;
    }
    const hit = TAPPABLE.find(
      (o) =>
        !(o.id === BAG_ID && this.bagTaken) &&
        Math.hypot(o.position.x - point.x, o.position.y - point.y) <= INSPECT_RADIUS,
    );
    if (hit) {
      this.pending = hit;
      this.walkNear(hit.position);
      return;
    }
    this.walkNear(point);
  }

  /**
   * Walks the boy to the free cell just left of the ranger's feet. True when he is there already or on his way;
   * false when there is no such cell or no walk.
   */
  private walkBesideRanger(): boolean {
    const walker = this.walker;
    if (!walker) return false;
    const beside = {
      x: RANGER_ANCHOR.x - RANGER_SIZE.width / 2 - CELL_SIZE / 2,
      y: RANGER_ANCHOR.y - CELL_SIZE / 2,
    };
    const free = nearestFreeCell(buildGrid(forestRoom), { x: Math.floor(beside.x / CELL_SIZE), y: Math.floor(beside.y / CELL_SIZE) });
    if (!free) {
      walker.cancel();
      return false;
    }
    // Already standing in that cell: nothing to walk, so the arrival fires on the next update.
    const here = walker.position;
    if (walker.state === 'idle' && Math.floor(here.x / CELL_SIZE) === free.x && Math.floor(here.y / CELL_SIZE) === free.y) return true;
    const target = { x: free.x * CELL_SIZE + CELL_SIZE / 2, y: free.y * CELL_SIZE + CELL_SIZE / 2 };
    if (!walker.tapTo(target)) {
      walker.cancel();
      return false;
    }
    return true;
  }

  /** Adds the ranger with his feet at RANGER_ANCHOR: looping idle, or the still frame under reduced motion. */
  private addRanger(): Phaser.GameObjects.Sprite {
    if (!this.anims.exists(RANGER_ANIM_KEY)) {
      this.anims.create({
        key: RANGER_ANIM_KEY,
        frames: this.anims.generateFrameNumbers(GARDEN_NEIGHBOUR_KEY, { start: 0, end: RANGER.data.frameCount - 1 }),
        frameRate: RANGER.data.fps,
        repeat: -1,
      });
    }
    const sprite = this.add
      .sprite(RANGER_ANCHOR.x, RANGER_ANCHOR.y, GARDEN_NEIGHBOUR_KEY, NEIGHBOUR_STILL_FRAME)
      .setOrigin(0.5, 1)
      .setTint(RANGER_TINT);
    if (this.reduceMotion) sprite.setFrame(NEIGHBOUR_STILL_FRAME);
    else sprite.play(RANGER_ANIM_KEY);
    return sprite;
  }

  /** Walks to the nearest free cell to a point: an object stands on blocked ground, so the boy goes beside it. */
  private walkNear(point: Point): void {
    const walker = this.walker;
    if (!walker) return;
    const free = nearestFreeCell(buildGrid(forestRoom), {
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
