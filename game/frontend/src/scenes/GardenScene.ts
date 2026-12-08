import Phaser from 'phaser';
import boyIdleData from '../art/boy/boy-idle.json';
import boyIdleUrl from '../art/boy/boy-idle.webp';
import boyWalkData from '../art/boy/boy-walk.json';
import boyWalkUrl from '../art/boy/boy-walk.webp';
import gardenUrl from '../art/garden-scene.webp';
import { playCrow } from '../audio/crowSound';
import { isDoorTap, isInRect } from '../room/doorHitArea';
import { isHenTap } from '../room/henHitAreas';
import { isNeighbourTap } from '../room/neighbourHitArea';
import { gardenRoom } from '../room/rooms/gardenRoom';
import { buildGrid, CELL_SIZE, createWalkController, directionForKey, type Direction, type WalkController } from '../room/walkController';
import { loadState, type GameState } from '../room/gameState';
import { canPlantSoilPatch } from '../room/interactions';
import { nearestFreeCell } from '../room/pathfinding';
import { tapToWorld } from '../room/tapToWorld';
import { createExitLabel, exitLabelAt, type ExitLabel } from '../ui/exitLabels';
import {
  BOY_WATER_ANIM_KEY,
  BOY_WATER_KEY,
  BOY_WATER_STILL_FRAME,
  CROW_ANIM_KEY,
  CROW_STILL_FRAME,
  GARDEN_EFFECTS,
  GARDEN_HENS_CROW_KEY,
  GARDEN_HENS_KEY,
  GARDEN_NEIGHBOUR_KEY,
  GROWN_KEY,
  GROWN_LOOP_KEY,
  PLANTING_ANIM_KEY,
  PLANTING_KEY,
  SOIL_PATCH_KEY,
  SPROUT_KEY,
  SPROUT_LOOP_KEY,
  createGardenAnimations,
  createHenCrowAnimation,
  createPatchMarkerSprite,
  createPlantingAnimations,
  createWateringAnimations,
  loadGardenAnimationSheets,
  loadPatchMarkerSheet,
  loadPlantingSheets,
  loadWateringSheets,
} from './gardenAnimations';

export const GARDEN_SCENE_KEY = 'garden';
export const GARDEN_HOOKS_KEY = 'gardenHooks';
export const GARDEN_STATE_KEY = 'gameState';
export interface GardenHooks {
  /** The boy stands at the cottage door after it was tapped. */
  onDoorTap?(): void;
  /** The boy stands at the garden gate after it was tapped. */
  onGateTap?(): void;
  /** A hen was tapped: its crow line goes in the dialogue panel. */
  onHenTap?(): void;
  /** The boy says a line: it goes in the dialogue panel. */
  onSay?(line: string): void;
  /** Plants the held seed in the soil patch. True when it was planted (the state and journal are saved by the hook). */
  onPlant?(): boolean;
  /** Waters the sprout: applies the watering rule, saves it and returns the boy's line. Called on arrival, and on a tap on the grown plant. */
  onWater?(): string;
  /** The boy has walked to the watered soil patch after a tap: harvests it once (the hook saves the state and the carrot). */
  onHarvest?(): void;
  /** The boy has walked to the neighbour after she was tapped: fires once per arrival. */
  onNeighbourTap?(): void;
  /** The boy walks away from the neighbour after arriving at her: fires once, when he first leaves that spot. */
  onNeighbourLeave?(): void;
  /** The boy walks on without a line of his own (an empty spot, a prop, a keyboard step): a saved-idea confirmation gives way to the idle line. */
  onWalkOn?(): void;
}

export const GARDEN_WIDTH = gardenRoom.width;
export const GARDEN_HEIGHT = gardenRoom.height;
/** The drawn garden gate's tap zone (x 144-176, y 160-180 in the art). */
export const GATE_AREA = { x: 144, y: 160, width: 32, height: 20 };
/**
 * across at the smallest real garden zoom (0.8125 on a 320-wide phone, where the canvas is 260 CSS px wide). It stops above the wheelbarrow (y 116) and touches neither the gate, the cottage door nor the hens.
 */
export const SOIL_PATCH_AREA = { x: 28, y: 60, width: 56, height: 55 };
/** The soil patch object in the garden room: its position is where the boy plants. */
const PATCH_OBJECT = gardenRoom.objects.find((o) => o.id === 'soil-patch')!;
/**
 * The arrow's tap zone in garden pixels: 56 across, so 44 CSS px at the smallest real zoom. It holds the
 * arrow (32x48, bottom-centre at PATCH_MARKER_ANCHOR) and stays clear of the gate, the cottage door and the hens.
 */
export const PATCH_MARKER_AREA = { x: 28, y: 24, width: 56, height: 56 };
/** Where the arrow's bottom-centre stands: just above the soil patch (48 px art centred on the patch). */
const PATCH_MARKER_ANCHOR = { x: PATCH_OBJECT.position.x, y: PATCH_OBJECT.position.y - 28 };
/** Draw order in the garden: the scene art is 0, the boy stands over it, and the arrow stands over the boy. */
const DEPTH_BOY = 10;
const DEPTH_PATCH_MARKER = 20;
/** Where the sprout stands: bottom-centre, a little below the patch's middle. */
export const SPROUT_ANCHOR = { x: PATCH_OBJECT.position.x, y: PATCH_OBJECT.position.y + 14 };
/** The boy's line when he arrives holding the seed. */
const PLANT_HINT_LINE = 'I could plant this seed at the soil patch.';
/** The boy's line once the seed is in the soil. */
const PLANTED_LINE = 'The seed is in the soil. Something green will grow here.';
/** What the patch says once a seed is in it. */
const PATCH_PLANTED_DESCRIPTION = 'A young sprout is growing in the soil patch.';
/** What the patch says once the seed went into the flower pot instead: no request for a seed. */
const PATCH_POT_DESCRIPTION = 'Bare soil. The seed went into the flower pot indoors.';
const WALK_SPEED = 60;
const DIRECTION_ORDER = boyIdleData.directions as Direction[];
/** How long a hen holds its still crow frame under reduced motion (the animation's length otherwise). */
const CROW_STILL_MS = 1000;
/** How long the boy holds his still watering frame under reduced motion (the animation's length otherwise). */
const WATER_STILL_MS = 1000;
/** The hens' drawn position and frame size, from the animation table: the hit area follows them. */
const HEN_EFFECT = GARDEN_EFFECTS.find((e) => e.key === GARDEN_HENS_KEY)!;
const HEN_ANCHOR = { x: HEN_EFFECT.x, y: HEN_EFFECT.y };
const HEN_SIZE = { width: HEN_EFFECT.data.frameWidth, height: HEN_EFFECT.data.frameHeight };
/** The neighbour's drawn position and frame size, from the animation table: her tap area follows them. */
const NEIGHBOUR_EFFECT = GARDEN_EFFECTS.find((e) => e.key === GARDEN_NEIGHBOUR_KEY)!;
const NEIGHBOUR_ANCHOR = { x: NEIGHBOUR_EFFECT.x, y: NEIGHBOUR_EFFECT.y };
const NEIGHBOUR_SIZE = { width: NEIGHBOUR_EFFECT.data.frameWidth, height: NEIGHBOUR_EFFECT.data.frameHeight };
/** The green console (the Game Shell) on the grass by the pond: its tap zone in garden pixels. */
export const CONSOLE_AREA = { x: 178, y: 112, width: 24, height: 28 };
/** The console's cell, the free cell beside it is where the boy stands. */
const CONSOLE_CELL = { x: CONSOLE_AREA.x + CONSOLE_AREA.width / 2, y: CONSOLE_AREA.y + CONSOLE_AREA.height / 2 };
/** The boy's line when he arrives beside the console. */
const CONSOLE_LINE = 'The Game Shell hums softly by the pond, keeping watch.';

/** Largest whole multiple of the garden that fits; below 1 only when it cannot fit at 1x. */
export function getGardenZoom(width: number, height: number): number {
  if (!(width > 0) || !(height > 0)) return 1;
  const fit = Math.min(width / GARDEN_WIDTH, height / GARDEN_HEIGHT);
  return fit >= 1 ? Math.floor(fit) : fit;
}

type Rect = { x: number; y: number; width: number; height: number };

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
function walkRoom(): typeof gardenRoom {
  const door = gardenRoom.objects.find((o) => o.id === 'cottage-door');
  if (!door) return gardenRoom;
  const cell: Rect = {
    x: Math.floor(door.position.x / CELL_SIZE) * CELL_SIZE,
    y: Math.floor(door.position.y / CELL_SIZE) * CELL_SIZE,
    width: CELL_SIZE,
    height: CELL_SIZE,
  };
  return { ...gardenRoom, blocked: gardenRoom.blocked.flatMap((r) => carve(r, cell)) };
}

export class GardenScene extends Phaser.Scene {
  private objects: Phaser.GameObjects.GameObject[] = [];
  private onResize?: () => void;
  private boy?: Phaser.GameObjects.Sprite;
  private walker?: WalkController;
  private reduceMotion = false;
  private shownAnim = '';
  private pendingDoor = false;
  private pendingGate = false;
  private state?: GameState;
  // True once the player has walked the boy in this scene; until then the saved position and facing stand.
  private moved = false;
  private henSprite?: Phaser.GameObjects.Sprite;
  // True while a hen is crowing: a tap then adds no second sound.
  private crowing = false;
  /** The live name of the door or gate under the pointer or the last tap. */
  private exitLabel?: ExitLabel;
  // True while the boy walks to the patch to plant the seed; a tap then adds no second plant.
  private pendingPlant = false;
  // True while the planting effect plays; taps on the patch do nothing until it ends.
  private planting = false;
  private plantFx?: Phaser.GameObjects.Sprite;
  private sprout?: Phaser.GameObjects.Sprite;
  private grown?: Phaser.GameObjects.Sprite;
  // True while the boy walks to the watered patch to harvest it; a tap then adds no second harvest.
  private pendingHarvest = false;
  // True while the boy walks to the sprout to water it; a tap then adds no second watering.
  private pendingWater = false;
  // True while the boy waters the sprout; taps and keys are ignored until it ends.
  private watering = false;
  private waterTimer?: Phaser.Time.TimerEvent;
  // The arrow over the soil patch: shown while a seed is held and the patch is empty.
  private patchMarker?: Phaser.GameObjects.Sprite;
  // True while the boy walks to the neighbour; the arrival hook then fires once.
  private pendingNeighbour = false;
  // True while the boy walks to the console; its line is said on arrival.
  private pendingConsole = false;
  // The spot beside the neighbour the boy arrived at; set while the neighbour is offered, cleared when he walks off it.
  private neighbourCell?: { x: number; y: number };

  constructor() {
    super(GARDEN_SCENE_KEY);
  }

  preload(): void {
    this.load.image('garden-scene', gardenUrl);
    loadGardenAnimationSheets(this);
    loadPlantingSheets(this);
    loadPatchMarkerSheet(this);
    loadWateringSheets(this);
    this.load.spritesheet('boy-idle', boyIdleUrl, { frameWidth: boyIdleData.frameWidth, frameHeight: boyIdleData.frameHeight });
    this.load.spritesheet('boy-walk', boyWalkUrl, { frameWidth: boyWalkData.frameWidth, frameHeight: boyWalkData.frameHeight });
  }

  create(): void {
    this.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.objects = [];
    this.objects.push(this.add.image(0, 0, 'garden-scene').setOrigin(0, 0));
    const effectSprites = createGardenAnimations(this, this.reduceMotion);
    this.objects.push(...effectSprites);
    this.henSprite = effectSprites[GARDEN_EFFECTS.findIndex((e) => e.key === GARDEN_HENS_KEY)];
    createHenCrowAnimation(this);
    this.crowing = false;

    // The soil patch: the picture always shows; the planting effect is hidden until it plays; the sprout shows once planted.
    createPlantingAnimations(this);
    createWateringAnimations(this);
    const patchPos = PATCH_OBJECT.position;
    this.objects.push(this.add.image(patchPos.x, patchPos.y, SOIL_PATCH_KEY).setOrigin(0.5, 0.5));
    this.plantFx = this.add.sprite(patchPos.x, patchPos.y, PLANTING_KEY, 0).setOrigin(0.5, 0.5).setVisible(false);
    this.sprout = this.add.sprite(SPROUT_ANCHOR.x, SPROUT_ANCHOR.y, SPROUT_KEY, 0).setOrigin(0.5, 1).setVisible(false);
    // The grown plant stands in the sprout's place once the sprout is watered.
    this.grown = this.add.sprite(SPROUT_ANCHOR.x, SPROUT_ANCHOR.y, GROWN_KEY, 0).setOrigin(0.5, 1).setVisible(false);
    this.objects.push(this.plantFx, this.sprout, this.grown);
    this.pendingPlant = false;
    this.pendingHarvest = false;
    this.planting = false;
    this.pendingWater = false;
    this.watering = false;
    // The arrow over the empty patch: the one marker that leads the boy to plant. Shown or hidden from the state.
    this.patchMarker = createPatchMarkerSprite(this, PATCH_MARKER_ANCHOR.x, PATCH_MARKER_ANCHOR.y, this.reduceMotion).setDepth(DEPTH_PATCH_MARKER);
    this.objects.push(this.patchMarker);

    const shared = this.game?.registry?.get(GARDEN_STATE_KEY) as GameState | undefined;
    const state = shared ?? loadState();
    this.state = state;
    if (state.patch === 'planted') {
      if (state.watered) this.showGrown();
      else this.showSprout();
    } else if (this.hasSeed() && this.seedAwaitsPatch()) {
      // Arriving with the seed: the boy says he could plant it here.
      this.sayLine(PLANT_HINT_LINE);
    }
    this.syncPatchMarker();
    const spawn = gardenRoom.spawn ?? { x: 160, y: 100 };
    const start = state.screen === 'garden' && state.position ? { x: state.position.x, y: state.position.y } : { ...spawn };
    const boy = this.add.sprite(start.x, start.y, 'boy-idle', 0).setOrigin(0.5, 1).setDepth(DEPTH_BOY);
    this.objects.push(boy);
    this.boy = boy;
    this.moved = false;
    this.walker = createWalkController({ room: walkRoom(), start });

    for (const { kind, sheet, data } of [
      { kind: 'idle', sheet: 'boy-idle', data: boyIdleData },
      { kind: 'walk', sheet: 'boy-walk', data: boyWalkData },
    ]) {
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
    this.shownAnim = '';
    this.showAnimation();

    const onPointer = (pointer: Phaser.Input.Pointer) => {
      const point = tapToWorld({ clientX: pointer.worldX, clientY: pointer.worldY }, { left: 0, top: 0, width: gardenRoom.width, height: gardenRoom.height }, gardenRoom);
      if (point) this.handleTap(point);
    };
    const onMove = (pointer: Phaser.Input.Pointer) => {
      const point = tapToWorld({ clientX: pointer.worldX, clientY: pointer.worldY }, { left: 0, top: 0, width: gardenRoom.width, height: gardenRoom.height }, gardenRoom);
      this.exitLabel?.show(point ? exitLabelAt('garden', point) : null);
    };
    const parent = this.game?.canvas?.parentElement;
    this.exitLabel = parent ? createExitLabel(parent) : undefined;
    this.exitLabel?.show(null);
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const dir = directionForKey(event.key);
      if (!dir || !this.boy || !this.walker || this.watering) return;
      event.preventDefault();
      const p = this.walker.position;
      if (this.boy.x !== p.x || this.boy.y !== p.y) return;
      this.pendingDoor = false;
      this.pendingGate = false;
      this.pendingPlant = false;
      this.pendingHarvest = false;
      this.pendingWater = false;
      this.pendingNeighbour = false;
      this.pendingConsole = false;
      this.hooks?.onWalkOn?.();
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
      this.pendingDoor = false;
      this.pendingGate = false;
      this.pendingPlant = false;
      this.pendingHarvest = false;
      this.planting = false;
      this.pendingWater = false;
      this.pendingNeighbour = false;
      this.neighbourCell = undefined;
      this.watering = false;
      this.waterTimer?.remove();
      this.waterTimer = undefined;
      this.plantFx = undefined;
      this.sprout = undefined;
      this.grown = undefined;
      this.patchMarker = undefined;
      this.henSprite = undefined;
      this.crowing = false;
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
    // A keyboard step moves the walker one cell without a walking state: the boy still has to
    // glide there, so a gap between him and the walker counts as moving too (as in the room).
    if (walker.state === 'walking' || boy.x !== walker.position.x || boy.y !== walker.position.y) this.moved = true;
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
    if (this.moved && walker.state === 'idle' && this.state && boy.x === walker.position.x && boy.y === walker.position.y) {
      this.state.screen = 'garden';
      this.state.position = { x: boy.x, y: boy.y };
      this.state.facing = walker.facing;
    }
    this.showAnimation();
    if (this.pendingDoor && walker.state === 'idle' && boy.x === walker.position.x && boy.y === walker.position.y) {
      this.pendingDoor = false;
      (this.game.registry.get(GARDEN_HOOKS_KEY) as GardenHooks | undefined)?.onDoorTap?.();
    }
    if (this.pendingGate && walker.state === 'idle' && boy.x === walker.position.x && boy.y === walker.position.y) {
      this.pendingGate = false;
      (this.game.registry.get(GARDEN_HOOKS_KEY) as GardenHooks | undefined)?.onGateTap?.();
    }
    if (this.pendingPlant && walker.state === 'idle' && boy.x === walker.position.x && boy.y === walker.position.y) {
      this.pendingPlant = false;
      this.pendingHarvest = false;
      this.arrivePlant();
    }
    if (this.pendingHarvest && walker.state === 'idle' && boy.x === walker.position.x && boy.y === walker.position.y) {
      this.pendingHarvest = false;
      this.arriveHarvest();
    }
    if (this.pendingWater && walker.state === 'idle' && boy.x === walker.position.x && boy.y === walker.position.y) {
      this.pendingWater = false;
      this.arriveWater();
    }
    if (this.pendingConsole && walker.state === 'idle' && boy.x === walker.position.x && boy.y === walker.position.y) {
      this.pendingConsole = false;
      this.sayLine(CONSOLE_LINE);
    }
    if (this.neighbourCell && (walker.position.x !== this.neighbourCell.x || walker.position.y !== this.neighbourCell.y)) {
      this.neighbourCell = undefined;
      this.hooks?.onNeighbourLeave?.();
    }
    if (this.pendingNeighbour && walker.state === 'idle' && boy.x === walker.position.x && boy.y === walker.position.y) {
      this.pendingNeighbour = false;
      this.neighbourCell = { x: walker.position.x, y: walker.position.y };
      this.hooks?.onNeighbourTap?.();
    }
  }

  private handleTap(point: { x: number; y: number }): void {
    const walker = this.walker;
    if (!walker || this.watering) return;
    this.exitLabel?.show(exitLabelAt('garden', point));
    // A hen is a tap target of its own: the boy does not walk, and a pending door, gate or planting is kept as it was.
    if (isHenTap(point, HEN_ANCHOR, HEN_SIZE)) {
      this.crow();
      return;
    }
    // The patch and the arrow over it are one tap target: both go to the same plant path.
    if (isInRect(point, SOIL_PATCH_AREA) || (this.patchMarker?.visible && isInRect(point, PATCH_MARKER_AREA))) {
      this.tapPatch();
      return;
    }
    // The neighbour: the boy walks to the free spot beside her; the arrival hook follows on arrival.
    if (isNeighbourTap(point, NEIGHBOUR_ANCHOR, NEIGHBOUR_SIZE)) {
      this.pendingNeighbour = this.walkToNeighbour();
      return;
    }
    // The green console by the pond: the boy walks beside it and its line is said on arrival.
    if (isInRect(point, CONSOLE_AREA)) {
      this.walkToConsole();
      return;
    }
    const door = gardenRoom.objects.find((o) => o.id === 'cottage-door');
    this.pendingDoor = false;
    this.pendingGate = false;
    this.pendingPlant = false;
    this.pendingHarvest = false;
    this.pendingWater = false;
    this.pendingNeighbour = false;
    this.pendingConsole = false;
    const gate = gardenRoom.objects.find((o) => o.id === 'garden-gate');
    if (gate && isInRect(point, GATE_AREA)) {
      this.pendingGate = true;
      if (!walker.tapTo({ x: gate.position.x, y: gate.position.y })) walker.cancel();
      return;
    }
    if (door && isDoorTap(point, door.position)) {
      this.pendingDoor = true;
      if (!walker.tapTo({ x: door.position.x, y: door.position.y })) walker.cancel();
      return;
    }
    // A tap on a blocked prop (well, wheelbarrow, ...) walks to the nearest free cell beside it.
    const grid = buildGrid(gardenRoom);
    const free = nearestFreeCell(grid, { x: Math.floor(point.x / CELL_SIZE), y: Math.floor(point.y / CELL_SIZE) });
    if (!free) return;
    this.hooks?.onWalkOn?.();
    walker.tapTo({ x: free.x * CELL_SIZE + CELL_SIZE / 2, y: free.y * CELL_SIZE + CELL_SIZE / 2 });
  }

  /**
   * Walks the boy to the free cell beside the console. Already there, the line is said at once, since
   * the walk has no move to arrive from; otherwise it is said on arrival.
   */
  private walkToConsole(): void {
    const walker = this.walker;
    if (!walker) return;
    this.pendingDoor = false;
    this.pendingGate = false;
    this.pendingPlant = false;
    this.pendingHarvest = false;
    this.pendingWater = false;
    this.pendingNeighbour = false;
    this.pendingConsole = false;
    const free = nearestFreeCell(buildGrid(gardenRoom), { x: Math.floor(CONSOLE_CELL.x / CELL_SIZE), y: Math.floor(CONSOLE_CELL.y / CELL_SIZE) });
    if (!free) return;
    const target = { x: free.x * CELL_SIZE + CELL_SIZE / 2, y: free.y * CELL_SIZE + CELL_SIZE / 2 };
    if (walker.state === 'idle' && target.x === walker.position.x && target.y === walker.position.y) {
      this.sayLine(CONSOLE_LINE);
      return;
    }
    this.hooks?.onWalkOn?.();
    this.pendingConsole = walker.tapTo(target);
    if (!this.pendingConsole) walker.cancel();
  }

  private get hooks(): GardenHooks | undefined {
    return this.game.registry.get(GARDEN_HOOKS_KEY) as GardenHooks | undefined;
  }

  private sayLine(line: string): void {
    this.hooks?.onSay?.(line);
  }

  private hasSeed(): boolean {
    return !!this.state?.inventory.some((i) => i.id === 'seed');
  }

  /**
   * The soil patch can be planted now: it is empty, the seed was not planted in the flower pot
   * (planting in one place rules out the other until START OVER), and the boy holds a seed or the
   * forest seed bag (see canPlantSoilPatch).
   */
  private seedAwaitsPatch(): boolean {
    return !!this.state && canPlantSoilPatch(this.state);
  }

  /** A plant can happen now: the seed awaits the patch and the planting hook is wired. */
  private canPlant(): boolean {
    return this.seedAwaitsPatch() && !!this.hooks?.onPlant;
  }

  /** What the patch says when no plant happens: its state, from the saved planting places. */
  private patchLine(): string {
    if (this.state?.patch === 'planted') return PATCH_PLANTED_DESCRIPTION;
    if (this.state?.pot === 'planted') return PATCH_POT_DESCRIPTION;
    return PATCH_OBJECT.inspect;
  }

  /** A planted patch that is watered in this planting can be harvested, once the hook is wired. */
  private canHarvest(): boolean {
    return this.state?.patch === 'planted' && this.state.watered && !!this.hooks?.onHarvest;
  }

  /** The boy walks to the watered patch; the harvest happens on arrival. */
  private harvestAtPatch(): void {
    if (this.watering || this.pendingHarvest) return;
    this.pendingHarvest = this.walkToPatch();
  }

  /** The boy is at the patch: the harvest hook is called once, then the patch is empty and the plant is hidden. */
  private arriveHarvest(): void {
    this.hooks?.onHarvest?.();
    this.hidePlant();
    this.syncPatchMarker();
  }

  /** Hides the sprout and the grown plant: the patch is empty after a harvest. */
  private hidePlant(): void {
    this.sprout?.anims.stop();
    this.sprout?.setVisible(false);
    this.grown?.anims.stop();
    this.grown?.setVisible(false);
  }

  /** A planted sprout can be watered, and a watered one reports the repeat line, once the hook is wired. */
  private canWaterPlant(): boolean {
    return this.state?.patch === 'planted' && !!this.hooks?.onWater;
  }

  /** The patch tap: plants the held seed, waters the sprout (the boy walks there first), reports a watered plant, or else says what the patch is. */
  private tapPatch(): void {
    if (this.planting || this.pendingPlant || this.watering || this.pendingWater || this.pendingHarvest) return;
    if (this.canPlant()) {
      this.plantAtPatch();
      return;
    }
    if (this.canHarvest()) {
      this.harvestAtPatch();
      return;
    }
    if (this.canWaterPlant()) {
      if (this.state?.watered) this.reportWatered();
      else this.waterAtPatch();
      return;
    }
    this.sayLine(this.patchLine());
  }

  /** A tap on the grown plant: the watering rule answers with the repeat line and changes nothing. */
  private reportWatered(): void {
    const line = this.hooks?.onWater?.();
    if (line !== undefined) this.sayLine(line);
  }

  /** The boy walks to the unwatered sprout; the watering happens on arrival. */
  private waterAtPatch(): void {
    if (this.watering || this.pendingWater) return;
    this.pendingWater = this.walkToPatch();
  }

  /**
   * The one plant-at-patch action: the patch tap and the inventory both call it. The boy walks to the
   * patch and plants the seed on arrival. Does nothing when no seed is held, the patch is planted, or a
   * planting is already under way, so repeated calls plant once.
   */
  plantAtPatch(): void {
    if (!this.walker || this.planting || this.pendingPlant || !this.canPlant()) return;
    this.pendingPlant = this.walkToPatch();
  }

  /**
   * Walks the boy to the free cell beside the neighbour: the one just left of her feet, on the path side.
   * False when there is no such cell or no walk.
   */
  private walkToNeighbour(): boolean {
    const walker = this.walker;
    if (!walker) return false;
    const beside = {
      x: NEIGHBOUR_ANCHOR.x - NEIGHBOUR_SIZE.width / 2 - CELL_SIZE / 2,
      y: NEIGHBOUR_ANCHOR.y - CELL_SIZE / 2,
    };
    const free = nearestFreeCell(buildGrid(gardenRoom), { x: Math.floor(beside.x / CELL_SIZE), y: Math.floor(beside.y / CELL_SIZE) });
    if (!free) return false;
    this.pendingDoor = false;
    this.pendingGate = false;
    this.pendingPlant = false;
    this.pendingHarvest = false;
    this.pendingWater = false;
    this.pendingConsole = false;
    const target = { x: free.x * CELL_SIZE + CELL_SIZE / 2, y: free.y * CELL_SIZE + CELL_SIZE / 2 };
    if (!walker.tapTo(target)) {
      walker.cancel();
      return false;
    }
    return true;
  }

  /**
   * Walks the boy to the free cell beside the soil patch. False when there is no such cell or no walk.
   * When he already stands on that cell (after planting, say) no walk is needed: the arrival is
   * picked up on the next update, so a tap on the patch still waters or harvests.
   */
  private walkToPatch(): boolean {
    const walker = this.walker;
    if (!walker) return false;
    const cell = { x: Math.floor(PATCH_OBJECT.position.x / CELL_SIZE), y: Math.floor(PATCH_OBJECT.position.y / CELL_SIZE) };
    const free = nearestFreeCell(buildGrid(gardenRoom), cell);
    if (!free) return false;
    this.pendingDoor = false;
    this.pendingGate = false;
    this.pendingNeighbour = false;
    this.pendingConsole = false;
    if (walker.cell.x === free.x && walker.cell.y === free.y) return walker.state === 'idle';
    const target = { x: free.x * CELL_SIZE + CELL_SIZE / 2, y: free.y * CELL_SIZE + CELL_SIZE / 2 };
    if (!walker.tapTo(target)) {
      walker.cancel();
      return false;
    }
    return true;
  }

  /**
   * The boy is at the sprout: the watering rule is applied (the hook saves it and journals the first time)
   * and the boy's line is said. Then the watering animation plays once, or a still frame under reduced motion.
   */
  private arriveWater(): void {
    const line = this.hooks?.onWater?.();
    if (line === undefined) return;
    this.sayLine(line);
    const boy = this.boy;
    if (!boy) return;
    this.watering = true;
    this.shownAnim = '';
    if (this.reduceMotion) {
      boy.setTexture(BOY_WATER_KEY, BOY_WATER_STILL_FRAME);
      this.waterTimer = this.time.delayedCall(WATER_STILL_MS, () => this.finishWatering());
    } else {
      boy.once('animationcomplete', () => this.finishWatering());
      boy.play(BOY_WATER_ANIM_KEY);
    }
  }

  /** The watering has played: the boy stands again and the grown plant replaces the sprout. */
  private finishWatering(): void {
    this.watering = false;
    this.waterTimer = undefined;
    this.shownAnim = '';
    this.showGrown();
  }

  /** Shows the grown plant in the sprout's place (its loop under normal motion; a still frame under reduced motion). */
  private showGrown(): void {
    const grown = this.grown;
    if (!grown) return;
    this.sprout?.anims.stop();
    this.sprout?.setVisible(false);
    grown.setVisible(true);
    if (!this.reduceMotion) grown.play(GROWN_LOOP_KEY);
  }

  /** The boy is at the patch: the seed is planted (the hook saves the state and journal), then the effect and the sprout. */
  private arrivePlant(): void {
    const used = this.hooks?.onPlant?.() ?? false;
    this.syncPatchMarker();
    if (!used) return;
    this.sayLine(PLANTED_LINE);
    const fx = this.plantFx;
    if (this.reduceMotion || !fx) {
      this.showSprout();
      return;
    }
    this.planting = true;
    fx.setVisible(true);
    fx.once('animationcomplete', () => this.finishPlanting());
    fx.play(PLANTING_ANIM_KEY);
  }

  /** The arrow shows exactly while the held seed awaits the soil patch. */
  private syncPatchMarker(): void {
    this.patchMarker?.setVisible(this.seedAwaitsPatch());
  }

  /** The planting effect has played: it is hidden and the sprout stands in its place. */
  private finishPlanting(): void {
    this.planting = false;
    this.plantFx?.setVisible(false);
    this.showSprout();
  }

  /** Shows the sprout (its idle loop under normal motion; a still frame under reduced motion). */
  private showSprout(): void {
    const sprout = this.sprout;
    if (!sprout) return;
    sprout.setVisible(true);
    if (!this.reduceMotion) sprout.play(SPROUT_LOOP_KEY);
  }

  /** The hen crows: its sound once, its crow animation (a still frame under reduced motion) and the line. */
  private crow(): void {
    (this.game.registry.get(GARDEN_HOOKS_KEY) as GardenHooks | undefined)?.onHenTap?.();
    if (this.crowing) return;
    this.crowing = true;
    // The sound is optional: where audio cannot start, the crow still shows and the hen still goes back to pecking.
    try {
      playCrow();
    } catch {
      // No audio context here (or it was refused): carry on without the sound.
    }
    const hen = this.henSprite;
    if (!hen) {
      this.crowing = false;
      return;
    }
    if (this.reduceMotion) {
      hen.setTexture(GARDEN_HENS_CROW_KEY, CROW_STILL_FRAME);
      this.time.delayedCall(CROW_STILL_MS, () => this.endCrow());
    } else {
      hen.once('animationcomplete', () => this.endCrow());
      hen.play(CROW_ANIM_KEY);
    }
  }

  /** The hen goes back to its idle peck. */
  private endCrow(): void {
    this.crowing = false;
    const hen = this.henSprite;
    if (!hen) return;
    if (this.reduceMotion) {
      hen.setTexture(GARDEN_HENS_KEY, 0);
    } else {
      hen.play(`${GARDEN_HENS_KEY}-loop`);
    }
  }

  private showAnimation(): void {
    const boy = this.boy;
    const walker = this.walker;
    if (!boy || !walker || this.watering) return;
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

  private fit(): void {
    const { width, height } = this.scale.gameSize;
    const cam = this.cameras.main;
    cam.setZoom(getGardenZoom(width, height));
    cam.centerOn(GARDEN_WIDTH / 2, GARDEN_HEIGHT / 2);
  }
}
