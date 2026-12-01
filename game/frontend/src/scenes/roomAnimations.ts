import type Phaser from 'phaser';
import birdData from '../art/room/bird.json';
import birdUrl from '../art/room/bird.webp';
import glowData from '../art/room/shell-glow.json';
import glowUrl from '../art/room/shell-glow.webp';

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
