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

export const GARDEN_EFFECTS: Effect[] = [
  { key: 'garden-clouds', url: cloudsUrl, data: cloudsData, x: 80, y: 34 },
  { key: 'garden-leaves', url: leavesUrl, data: leavesData, x: 270, y: 76 },
  { key: 'garden-washing', url: washingUrl, data: washingData, x: 75, y: 108 },
  { key: 'garden-hens', url: hensUrl, data: hensData, x: 105, y: 160 },
  { key: 'garden-shell-glow', url: glowUrl, data: glowData, x: 135, y: 150 },
];

export function loadGardenAnimationSheets(scene: Phaser.Scene): void {
  for (const e of GARDEN_EFFECTS) {
    scene.load.spritesheet(e.key, e.url, { frameWidth: e.data.frameWidth, frameHeight: e.data.frameHeight });
  }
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
