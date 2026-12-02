import type Phaser from 'phaser';
import boyIdleData from '../art/winter-boy-idle.json';
import boyIdleUrl from '../art/winter-boy-idle.png';
import boyWalkData from '../art/winter-boy-walk.json';
import boyWalkUrl from '../art/winter-boy-walk.png';
import lightsData from '../art/winter-lights.json';
import lightsUrl from '../art/winter-lights.png';
import smokeData from '../art/winter-smoke.json';
import smokeUrl from '../art/winter-smoke.png';
import snowData from '../art/winter-snow.json';
import snowUrl from '../art/winter-snow.png';
import starData from '../art/winter-star.json';
import starUrl from '../art/winter-star.png';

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
  /** Bottom-centre anchor in winter scene pixels (320x180). */
  x: number;
  y: number;
}

/** Winter effect sprites. Each sheet's frame must stay inside the scene from its anchor (checked in tests). */
export const WINTER_EFFECTS: Effect[] = [
  // falling snow over the middle of the garden
  { key: 'winter-snow', url: snowUrl, data: snowData, x: 160, y: 180 },
  // fairy lights along the cottage eaves
  { key: 'winter-lights', url: lightsUrl, data: lightsData, x: 160, y: 60 },
  // chimney smoke, right of the cottage roof
  { key: 'winter-smoke', url: smokeUrl, data: smokeData, x: 196, y: 56 },
  // star on top of the decorated tree
  { key: 'winter-star', url: starUrl, data: starData, x: 40, y: 36 },
];

/** Frame held by every effect sprite under reduced motion. */
export const WINTER_STILL_FRAME = 0;

/** Animation and texture keys of the boy; animations are `<key>-<direction>`. */
export const WINTER_BOY_IDLE_KEY = 'winter-boy-idle';
export const WINTER_BOY_WALK_KEY = 'winter-boy-walk';

export function loadWinterAnimationSheets(scene: Phaser.Scene): void {
  for (const e of WINTER_EFFECTS) {
    scene.load.spritesheet(e.key, e.url, { frameWidth: e.data.frameWidth, frameHeight: e.data.frameHeight });
  }
}

export function loadWinterBoySheets(scene: Phaser.Scene): void {
  scene.load.spritesheet(WINTER_BOY_IDLE_KEY, boyIdleUrl, { frameWidth: boyIdleData.frameWidth, frameHeight: boyIdleData.frameHeight });
  scene.load.spritesheet(WINTER_BOY_WALK_KEY, boyWalkUrl, { frameWidth: boyWalkData.frameWidth, frameHeight: boyWalkData.frameHeight });
}

/** Adds the effect sprites: looping frame animations, or a still frame under reduced motion. */
export function createWinterAnimations(scene: Phaser.Scene, reduceMotion: boolean): Phaser.GameObjects.Sprite[] {
  return WINTER_EFFECTS.map((e) => {
    const animKey = `${e.key}-loop`;
    if (!scene.anims.exists(animKey)) {
      scene.anims.create({
        key: animKey,
        frames: scene.anims.generateFrameNumbers(e.key, { start: 0, end: e.data.frameCount - 1 }),
        frameRate: e.data.fps,
        repeat: -1,
      });
    }
    const sprite = scene.add.sprite(e.x, e.y, e.key, WINTER_STILL_FRAME).setOrigin(0.5, 1);
    if (!reduceMotion) sprite.play(animKey);
    return sprite;
  });
}

/** Registers the boy's idle and walk animations, one per direction, each over its own row of frames. */
export function createWinterBoyAnimations(scene: Phaser.Scene): void {
  for (const [kind, data] of [
    [WINTER_BOY_IDLE_KEY, boyIdleData],
    [WINTER_BOY_WALK_KEY, boyWalkData],
  ] as const) {
    boyIdleData.directions.forEach((dir, row) => {
      const key = `${kind}-${dir}`;
      if (scene.anims.exists(key)) return;
      scene.anims.create({
        key,
        frames: scene.anims.generateFrameNumbers(kind, {
          start: row * data.framesPerDirection,
          end: row * data.framesPerDirection + data.framesPerDirection - 1,
        }),
        frameRate: data.fps,
        repeat: -1,
      });
    });
  }
}
