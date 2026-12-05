import type Phaser from 'phaser';
import hensData from '../art/garden-hens.json';
import hensUrl from '../art/garden-hens.png';
import washingData from '../art/garden-washing.json';
import washingUrl from '../art/garden-washing.png';
import leavesData from '../art/garden-leaves.json';
import leavesUrl from '../art/garden-leaves.png';
import cloudsData from '../art/garden-clouds.json';
import cloudsUrl from '../art/garden-clouds.png';
import glowData from '../art/garden-shell-glow.json';
import glowUrl from '../art/garden-shell-glow.png';
import crowData from '../art/garden-hens-crow.json';
import crowUrl from '../art/garden-hens-crow.png';
import plantingData from '../art/garden-planting.json';
import sproutData from '../art/garden-sprout.json';
import boyWaterData from '../../public/art/garden/boy-water.json';
import grownPlantData from '../../public/art/garden/grown-plant.json';
import patchMarkerData from '../../public/assets/garden/patch-marker.json';
import neighbourIdleData from '../../public/art/garden/neighbour-idle.json';

interface SheetData {
  frameWidth: number;
  frameHeight: number;
  frameCount: number;
  fps: number;
}

interface Effect {
  key: string;
  url: string;
  data: SheetData;
  /** Bottom-centre anchor in garden pixels. */
  x: number;
  y: number;
}

export interface TargetArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Named areas of the 320x180 garden art that each animation sprite must stay inside. */
export const GARDEN_TARGET_AREAS = {
  /** Washing line with hanging clothes, left of the cottage. */
  washing: { x: 62, y: 84, width: 70, height: 34 },
  /** The Game Shell standing beside the path, left of the pond. */
  shellGlow: { x: 172, y: 104, width: 36, height: 38 },
  /** Open grass between the flower bed and the path, above the fence. */
  hens: { x: 100, y: 104, width: 40, height: 34 },
  /** Grass on the far side of the path, beside the cottage wall and above the pond: she stands on the path's edge. */
  neighbour: { x: 184, y: 62, width: 32, height: 48 },
  /** Canopy of the right-hand oak. */
  leaves: { x: 225, y: 10, width: 85, height: 80 },
} satisfies Record<string, TargetArea>;

const A = GARDEN_TARGET_AREAS;
/** Bottom-centre anchor that puts a frame of the given size at the bottom-centre of an area. */
const anchor = (a: TargetArea, _frameWidth: number) => ({ x: a.x + a.width / 2, y: a.y + a.height });

const gardenArtUrl = (file: string) => `${import.meta.env.BASE_URL}art/garden/${file}`;

/** The garden neighbour: an elderly woman beside the path, a looping idle sheet (its table entry is below). */
export const GARDEN_NEIGHBOUR_KEY = 'garden-neighbour';
/** Frame the neighbour holds under reduced motion. */
export const NEIGHBOUR_STILL_FRAME = 0;

export const GARDEN_EFFECTS: Effect[] = [
  { key: 'garden-clouds', url: cloudsUrl, data: cloudsData, x: 80, y: 34 },
  { key: 'garden-leaves', url: leavesUrl, data: leavesData, ...anchor(A.leaves, 64) },
  { key: 'garden-washing', url: washingUrl, data: washingData, ...anchor(A.washing, 64) },
  { key: 'garden-hens', url: hensUrl, data: hensData, ...anchor(A.hens, 32) },
  { key: 'garden-shell-glow', url: glowUrl, data: glowData, ...anchor(A.shellGlow, 32) },
  { key: GARDEN_NEIGHBOUR_KEY, url: gardenArtUrl('neighbour-idle.png'), data: neighbourIdleData, ...anchor(A.neighbour, 32) },
];

/** The hens' idle sheet: a looping peck, drawn at the hens area. */
export const GARDEN_HENS_KEY = 'garden-hens';
/** The hens' crow sheet: the same hen, neck up and wings lifted, played once per tap. */
export const GARDEN_HENS_CROW_KEY = 'garden-hens-crow';
/** Frame of the crow sheet held under reduced motion: the neck fully stretched, beak open. */
export const CROW_STILL_FRAME = 2;
/** Name of the one-shot crow animation built from the crow sheet. */
export const CROW_ANIM_KEY = 'garden-hens-crow-once';

export function loadGardenAnimationSheets(scene: Phaser.Scene): void {
  for (const e of GARDEN_EFFECTS) {
    scene.load.spritesheet(e.key, e.url, { frameWidth: e.data.frameWidth, frameHeight: e.data.frameHeight });
  }
  scene.load.spritesheet(GARDEN_HENS_CROW_KEY, crowUrl, { frameWidth: crowData.frameWidth, frameHeight: crowData.frameHeight });
}

/** Register the one-shot crow animation (it plays once and stops on its last frame). */
export function createHenCrowAnimation(scene: Phaser.Scene): void {
  if (scene.anims.exists(CROW_ANIM_KEY)) return;
  scene.anims.create({
    key: CROW_ANIM_KEY,
    frames: scene.anims.generateFrameNumbers(GARDEN_HENS_CROW_KEY, { start: 0, end: crowData.frameCount - 1 }),
    frameRate: crowData.fps,
    repeat: 0,
  });
}

/** The soil patch picture, the planting effect (plays once) and the sprout (idle loop). */
export const SOIL_PATCH_KEY = 'garden-soil-patch';
export const PLANTING_KEY = 'garden-planting';
export const PLANTING_ANIM_KEY = 'garden-planting-once';
export const SPROUT_KEY = 'garden-sprout';
export const SPROUT_LOOP_KEY = 'garden-sprout-loop';

export function loadPlantingSheets(scene: Phaser.Scene): void {
  scene.load.image(SOIL_PATCH_KEY, gardenArtUrl('soil-patch.png'));
  scene.load.spritesheet(PLANTING_KEY, gardenArtUrl('planting.png'), {
    frameWidth: plantingData.frameWidth,
    frameHeight: plantingData.frameHeight,
  });
  scene.load.spritesheet(SPROUT_KEY, gardenArtUrl('sprout.png'), {
    frameWidth: sproutData.frameWidth,
    frameHeight: sproutData.frameHeight,
  });
}

/** Register the planting (once) and sprout (loop) animations from their sheet files. */
export function createPlantingAnimations(scene: Phaser.Scene): void {
  if (!scene.anims.exists(PLANTING_ANIM_KEY)) {
    scene.anims.create({
      key: PLANTING_ANIM_KEY,
      frames: scene.anims.generateFrameNumbers(PLANTING_KEY, { start: 0, end: plantingData.frameCount - 1 }),
      frameRate: plantingData.fps,
      repeat: 0,
    });
  }
  if (!scene.anims.exists(SPROUT_LOOP_KEY)) {
    scene.anims.create({
      key: SPROUT_LOOP_KEY,
      frames: scene.anims.generateFrameNumbers(SPROUT_KEY, { start: 0, end: sproutData.frameCount - 1 }),
      frameRate: sproutData.fps,
      repeat: -1,
    });
  }
}

/** The boy's watering sheet (plays once on the boy) and the grown plant (an idle loop, like the sprout). */
export const BOY_WATER_KEY = 'boy-water';
export const BOY_WATER_ANIM_KEY = 'boy-water-once';
/** Frame the boy holds while watering under reduced motion. */
export const BOY_WATER_STILL_FRAME = 0;
export const GROWN_KEY = 'garden-grown-plant';
export const GROWN_LOOP_KEY = 'garden-grown-plant-loop';

export function loadWateringSheets(scene: Phaser.Scene): void {
  scene.load.spritesheet(BOY_WATER_KEY, gardenArtUrl('boy-water.png'), {
    frameWidth: boyWaterData.frameWidth,
    frameHeight: boyWaterData.frameHeight,
  });
  scene.load.spritesheet(GROWN_KEY, gardenArtUrl('grown-plant.png'), {
    frameWidth: grownPlantData.frameWidth,
    frameHeight: grownPlantData.frameHeight,
  });
}

/** Register the watering (once) and grown plant (loop) animations from their sheet files. */
export function createWateringAnimations(scene: Phaser.Scene): void {
  if (!scene.anims.exists(BOY_WATER_ANIM_KEY)) {
    scene.anims.create({
      key: BOY_WATER_ANIM_KEY,
      frames: scene.anims.generateFrameNumbers(BOY_WATER_KEY, { start: 0, end: boyWaterData.frameCount - 1 }),
      frameRate: boyWaterData.fps,
      repeat: 0,
    });
  }
  if (!scene.anims.exists(GROWN_LOOP_KEY)) {
    scene.anims.create({
      key: GROWN_LOOP_KEY,
      frames: scene.anims.generateFrameNumbers(GROWN_KEY, { start: 0, end: grownPlantData.frameCount - 1 }),
      frameRate: grownPlantData.fps,
      repeat: -1,
    });
  }
}

/** The arrow over the empty soil patch: a bobbing sprite sheet (frame size, count and rate from its json). */
export const PATCH_MARKER_KEY = 'garden-patch-marker';
export const PATCH_MARKER_ANIM_KEY = 'garden-patch-marker-loop';
/** Frame held under reduced motion. */
export const PATCH_MARKER_STILL_FRAME = 0;

const patchMarkerUrl = `${import.meta.env.BASE_URL}assets/garden/patch-marker.png`;

export function loadPatchMarkerSheet(scene: Phaser.Scene): void {
  scene.load.spritesheet(PATCH_MARKER_KEY, patchMarkerUrl, {
    frameWidth: patchMarkerData.frameWidth,
    frameHeight: patchMarkerData.frameHeight,
  });
}

/**
 * Adds the arrow with its bottom-centre at x, y and loops it at the json rate. Under reduced motion it
 * holds its still frame instead. The loop is registered once however many arrows are added.
 */
export function createPatchMarkerSprite(scene: Phaser.Scene, x: number, y: number, reduceMotion: boolean): Phaser.GameObjects.Sprite {
  if (!scene.anims.exists(PATCH_MARKER_ANIM_KEY)) {
    scene.anims.create({
      key: PATCH_MARKER_ANIM_KEY,
      frames: scene.anims.generateFrameNumbers(PATCH_MARKER_KEY, { start: 0, end: patchMarkerData.frameCount - 1 }),
      frameRate: patchMarkerData.fps,
      repeat: -1,
    });
  }
  const sprite = scene.add.sprite(x, y, PATCH_MARKER_KEY, PATCH_MARKER_STILL_FRAME).setOrigin(0.5, 1);
  if (reduceMotion) sprite.setFrame(PATCH_MARKER_STILL_FRAME);
  else sprite.play(PATCH_MARKER_ANIM_KEY);
  return sprite;
}

/** Register looping frame animations and add their sprites; under reduced motion they hold frame 0. */
export function createGardenAnimations(scene: Phaser.Scene, reduceMotion: boolean): Phaser.GameObjects.Sprite[] {
  return GARDEN_EFFECTS.map((e) => {
    const animKey = `${e.key}-loop`;
    if (!scene.anims.exists(animKey)) {
      scene.anims.create({
        key: animKey,
        frames: scene.anims.generateFrameNumbers(e.key, { start: 0, end: e.data.frameCount - 1 }),
        frameRate: e.data.fps,
        repeat: -1,
      });
    }
    const sprite = scene.add.sprite(e.x, e.y, e.key, 0).setOrigin(0.5, 1);
    if (!reduceMotion) sprite.play(animKey);
    return sprite;
  });
}
