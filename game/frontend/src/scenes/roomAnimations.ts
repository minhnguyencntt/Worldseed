import type Phaser from 'phaser';
import birdData from '../art/room/bird.json';
import birdUrl from '../art/room/bird.webp';
import glowData from '../art/room/shell-glow.json';
import glowUrl from '../art/room/shell-glow.webp';
import potSproutData from '../../public/art/room/pot-sprout.json';
import potSproutUrl from '../../public/art/room/pot-sprout.png';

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
  /** Bottom-centre anchor in room pixels. */
  x: number;
  y: number;
}

export const BIRD_KEY = 'bird';
export const SHELL_GLOW_KEY = 'shell-glow';
export const POT_SPROUT_KEY = 'pot-sprout';

const EFFECTS: Effect[] = [
  { key: BIRD_KEY, url: birdUrl, data: birdData, x: 160, y: 82 }, // window sill
  { key: SHELL_GLOW_KEY, url: glowUrl, data: glowData, x: 222, y: 102 }, // Game Shell on the table
];

export function loadRoomAnimationSheets(scene: Phaser.Scene): void {
  for (const e of EFFECTS) {
    scene.load.spritesheet(e.key, e.url, {
      frameWidth: e.data.frameWidth,
      frameHeight: e.data.frameHeight,
    });
  }
}

/** Loads the sprout sheet for the flower pot. Its sprite is only added once the seed is planted. */
export function loadPotSproutSheet(scene: Phaser.Scene): void {
  scene.load.spritesheet(POT_SPROUT_KEY, potSproutUrl, {
    frameWidth: potSproutData.frameWidth,
    frameHeight: potSproutData.frameHeight,
  });
}

/** A sprout looping in the pot centred at (x, y); under reduced motion it stays on frame 0. */
export function createPotSprout(
  scene: Phaser.Scene,
  x: number,
  y: number,
  reduceMotion: boolean,
): Phaser.GameObjects.Sprite {
  const animKey = `${POT_SPROUT_KEY}-loop`;
  if (!scene.anims.exists(animKey)) {
    scene.anims.create({
      key: animKey,
      frames: scene.anims.generateFrameNumbers(POT_SPROUT_KEY, { start: 0, end: potSproutData.frameCount - 1 }),
      frameRate: potSproutData.fps,
      repeat: -1,
    });
  }
  const sprite = scene.add.sprite(x, y, POT_SPROUT_KEY, 0).setOrigin(0.5, 0.5);
  if (!reduceMotion) sprite.play(animKey);
  return sprite;
}

/** Register the looping animations and add their sprites; under reduced motion they stay on frame 0. */
export function createRoomAnimations(scene: Phaser.Scene, reduceMotion: boolean): Phaser.GameObjects.Sprite[] {
  return EFFECTS.map((e) => {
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
