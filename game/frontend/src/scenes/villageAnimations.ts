import type Phaser from 'phaser';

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
  /** Bottom-centre anchor in village scene pixels (320x180). */
  x: number;
  y: number;
}

const artUrl = (file: string) => `${import.meta.env.BASE_URL}art/village/${file}`;

/**
 * Village effect sprites: one sheet per effect, one row of frames. The frame data mirrors each sheet's
 * .json file (checked in tests). Each frame must stay inside the scene from its anchor.
 */
export const VILLAGE_EFFECTS: Effect[] = [
  // falling snow over the square
  {
    key: 'village-snow',
    url: artUrl('village-snow.png'),
    data: { frameWidth: 48, frameHeight: 64, frameCount: 4, fps: 6 },
    x: 160,
    y: 180,
  },
  // pennant flags strung between the shops, above the well roof
  {
    key: 'village-flags',
    url: artUrl('village-flags.png'),
    data: { frameWidth: 64, frameHeight: 48, frameCount: 4, fps: 5 },
    x: 160,
    y: 48,
  },
  // cocoa steam from the stall in the lower left
  {
    key: 'village-cocoa-steam',
    url: artUrl('village-cocoa-steam.png'),
    data: { frameWidth: 32, frameHeight: 48, frameCount: 4, fps: 4 },
    x: 70,
    y: 140,
  },
];

/** Frame held by every effect sprite under reduced motion. */
export const VILLAGE_STILL_FRAME = 0;

export function loadVillageAnimationSheets(scene: Phaser.Scene): void {
  for (const e of VILLAGE_EFFECTS) {
    scene.load.spritesheet(e.key, e.url, { frameWidth: e.data.frameWidth, frameHeight: e.data.frameHeight });
  }
}

/** Adds the effect sprites: looping frame animations, or a still frame under reduced motion. */
export function createVillageAnimations(scene: Phaser.Scene, reduceMotion: boolean): Phaser.GameObjects.Sprite[] {
  return VILLAGE_EFFECTS.map((e) => {
    const animKey = `${e.key}-loop`;
    if (!scene.anims.exists(animKey)) {
      scene.anims.create({
        key: animKey,
        frames: scene.anims.generateFrameNumbers(e.key, { start: 0, end: e.data.frameCount - 1 }),
        frameRate: e.data.fps,
        repeat: -1,
      });
    }
    const sprite = scene.add.sprite(e.x, e.y, e.key, VILLAGE_STILL_FRAME).setOrigin(0.5, 1);
    if (!reduceMotion) sprite.play(animKey);
    return sprite;
  });
}
