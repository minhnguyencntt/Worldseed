import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  VILLAGE_EFFECTS,
  VILLAGE_STILL_FRAME,
  createVillageAnimations,
  loadVillageAnimationSheets,
} from './villageAnimations';

const SCENE_WIDTH = 320;
const SCENE_HEIGHT = 180;
const EFFECT_KEYS = ['village-snow', 'village-flags', 'village-cocoa-steam'];
const ART_DIR = join(__dirname, '..', '..', 'public', 'art', 'village');

interface SheetFile {
  frameWidth: number;
  frameHeight: number;
  frameCount: number;
  fps: number;
}

const sheetFile = (key: string): SheetFile => JSON.parse(readFileSync(join(ART_DIR, `${key}.json`), 'utf8'));

/** Width and height of a PNG file, read from its IHDR chunk. */
function pngSize(key: string): { width: number; height: number } {
  const bytes = readFileSync(join(ART_DIR, `${key}.png`));
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

/** A minimal stand-in for the Phaser scene parts the animation helpers use. */
function fakeScene() {
  const created = new Set<string>();
  const sheets: { key: string; url: string; config: any }[] = [];
  const configs: any[] = [];
  const sprites: any[] = [];
  const scene = {
    load: {
      spritesheet: (key: string, url: string, config: any) => void sheets.push({ key, url, config }),
    },
    anims: {
      exists: (key: string) => created.has(key),
      create: (config: any) => {
        created.add(config.key);
        configs.push(config);
      },
      generateFrameNumbers: (key: string, range: { start: number; end: number }) => ({ key, range }),
    },
    add: {
      sprite: (x: number, y: number, key: string, frame: number) => {
        const sprite: any = {
          x,
          y,
          key,
          frame,
          played: [] as string[],
          setOrigin() {
            return sprite;
          },
          play(animKey: string) {
            if (!created.has(animKey)) throw new Error(`Missing animation: ${animKey}`);
            sprite.played.push(animKey);
          },
        };
        sprites.push(sprite);
        return sprite;
      },
    },
  };
  return { scene: scene as any, sheets, configs, sprites };
}

describe('village effect table', () => {
  it('has the snow, flags and cocoa steam effects', () => {
    expect(VILLAGE_EFFECTS.map((e) => e.key).sort()).toEqual([...EFFECT_KEYS].sort());
  });

  it.each(EFFECT_KEYS)('%s has frame data that matches its json file', (key) => {
    const e = VILLAGE_EFFECTS.find((v) => v.key === key)!;
    const file = sheetFile(key);
    expect(e.data.frameWidth).toBe(file.frameWidth);
    expect(e.data.frameHeight).toBe(file.frameHeight);
    expect(e.data.frameCount).toBe(file.frameCount);
    expect(e.data.fps).toBe(file.fps);
  });

  it.each(EFFECT_KEYS)('%s sheet is one row of its frames at the json frame size', (key) => {
    const file = sheetFile(key);
    const size = pngSize(key);
    expect(size.width).toBe(file.frameWidth * file.frameCount);
    expect(size.height).toBe(file.frameHeight);
  });

  it.each(EFFECT_KEYS)('%s stays inside the 320x180 scene from its anchor', (key) => {
    const e = VILLAGE_EFFECTS.find((v) => v.key === key)!;
    expect(e.x - e.data.frameWidth / 2).toBeGreaterThanOrEqual(0);
    expect(e.x + e.data.frameWidth / 2).toBeLessThanOrEqual(SCENE_WIDTH);
    expect(e.y - e.data.frameHeight).toBeGreaterThanOrEqual(0);
    expect(e.y).toBeLessThanOrEqual(SCENE_HEIGHT);
  });

  it('keeps the still frame at frame 0', () => {
    expect(VILLAGE_STILL_FRAME).toBe(0);
  });
});

describe('loadVillageAnimationSheets', () => {
  it('loads each effect sheet with the frame size from its json', () => {
    const { scene, sheets } = fakeScene();
    loadVillageAnimationSheets(scene);
    for (const key of EFFECT_KEYS) {
      const sheet = sheets.find((s) => s.key === key);
      expect(sheet, `${key} is loaded`).toBeTruthy();
      expect(sheet!.config.frameWidth).toBe(sheetFile(key).frameWidth);
      expect(sheet!.config.frameHeight).toBe(sheetFile(key).frameHeight);
    }
  });
});

describe('village effect animations', () => {
  it('builds a looping animation over every frame at the json frame rate', () => {
    const { scene, configs } = fakeScene();
    createVillageAnimations(scene, false);
    for (const key of EFFECT_KEYS) {
      const config = configs.find((c) => c.frames.key === key);
      expect(config, `${key} has an animation`).toBeTruthy();
      expect(config.frames.range).toEqual({ start: 0, end: sheetFile(key).frameCount - 1 });
      expect(config.frameRate).toBe(sheetFile(key).fps);
      expect(config.repeat).toBe(-1);
    }
  });

  it('plays every effect sprite when motion is allowed', () => {
    const { scene, sprites } = fakeScene();
    createVillageAnimations(scene, false);
    expect(sprites).toHaveLength(EFFECT_KEYS.length);
    for (const s of sprites) expect(s.played.length, `${s.key} plays`).toBeGreaterThan(0);
  });

  it('holds every effect on one frame under reduced motion and never plays it', () => {
    const { scene, sprites } = fakeScene();
    createVillageAnimations(scene, true);
    expect(sprites).toHaveLength(EFFECT_KEYS.length);
    for (const s of sprites) {
      expect(s.played, `${s.key} does not play`).toEqual([]);
      expect(s.frame, `${s.key} holds the still frame`).toBe(VILLAGE_STILL_FRAME);
    }
  });

  it('returns the effect sprites so the scene can remove them on shutdown', () => {
    const { scene, sprites } = fakeScene();
    const returned = createVillageAnimations(scene, false);
    expect(returned).toEqual(sprites);
  });
});
