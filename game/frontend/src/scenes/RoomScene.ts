import Phaser from 'phaser';
import boyIdleData from '../art/boy/boy-idle.json';
import boyIdleUrl from '../art/boy/boy-idle.webp';
import roomShellUrl from '../art/room/room-shell.webp';
import bedUrl from '../art/room/bed.webp';
import wardrobeUrl from '../art/room/wardrobe.webp';
import shelvesUrl from '../art/room/shelves.webp';
import tableUrl from '../art/room/table.webp';
import doorUrl from '../art/room/door.webp';
import mapUrl from '../art/room/map.webp';
import backpackUrl from '../art/room/backpack.webp';

export const ROOM_SCENE_KEY = 'room';
export const ROOM_WIDTH = 320;
export const ROOM_HEIGHT = 180;

/** Largest whole multiple of the room that fits; below 1 only when the room cannot fit at 1x. */
export function getRoomZoom(width: number, height: number): number {
  if (!(width > 0) || !(height > 0)) return 1;
  const fit = Math.min(width / ROOM_WIDTH, height / ROOM_HEIGHT);
  return fit >= 1 ? Math.floor(fit) : fit;
}

/** Furniture images with their bottom-centre anchor inside the 320x180 room. */
const FURNITURE: { key: string; url: string; x: number; y: number }[] = [
  { key: 'shelves', url: shelvesUrl, x: 60, y: 62 },
  { key: 'map', url: mapUrl, x: 200, y: 48 },
  { key: 'wardrobe', url: wardrobeUrl, x: 270, y: 70 },
  { key: 'bed', url: bedUrl, x: 50, y: 118 },
  { key: 'table', url: tableUrl, x: 240, y: 128 },
  { key: 'backpack', url: backpackUrl, x: 110, y: 160 },
  { key: 'door', url: doorUrl, x: 160, y: 180 },
];

const BOY_START = { x: 160, y: 120 };
const IDLE_ANIM = 'boy-idle-down';

export class RoomScene extends Phaser.Scene {
  private objects: Phaser.GameObjects.GameObject[] = [];
  private onResize?: () => void;

  constructor() {
    super(ROOM_SCENE_KEY);
  }

  preload(): void {
    this.load.image('room-shell', roomShellUrl);
    for (const f of FURNITURE) this.load.image(f.key, f.url);
    this.load.spritesheet('boy-idle', boyIdleUrl, {
      frameWidth: boyIdleData.frameWidth,
      frameHeight: boyIdleData.frameHeight,
    });
  }

  create(): void {
    this.objects = [];
    this.objects.push(this.add.image(0, 0, 'room-shell').setOrigin(0, 0));
    for (const f of FURNITURE) {
      this.objects.push(this.add.image(f.x, f.y, f.key).setOrigin(0.5, 1));
    }

    const boy = this.add.sprite(BOY_START.x, BOY_START.y, 'boy-idle', 0).setOrigin(0.5, 1);
    this.objects.push(boy);

    if (!this.anims.exists(IDLE_ANIM)) {
      this.anims.create({
        key: IDLE_ANIM,
        frames: this.anims.generateFrameNumbers('boy-idle', {
          start: 0,
          end: boyIdleData.framesPerDirection - 1,
        }),
        frameRate: boyIdleData.fps,
        repeat: -1,
      });
    }
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduce) boy.play(IDLE_ANIM);

    this.onResize = () => this.fit();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.onResize);
    this.fit();

    const cleanup = () => {
      if (this.onResize) this.scale.off(Phaser.Scale.Events.RESIZE, this.onResize);
      this.onResize = undefined;
      for (const o of this.objects) o.destroy();
      this.objects = [];
    };
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, cleanup);
  }

  /** Integer-zoom the room and centre it in the canvas. */
  private fit(): void {
    const { width, height } = this.scale.gameSize;
    const cam = this.cameras.main;
    cam.setZoom(getRoomZoom(width, height));
    cam.centerOn(ROOM_WIDTH / 2, ROOM_HEIGHT / 2);
  }
}
