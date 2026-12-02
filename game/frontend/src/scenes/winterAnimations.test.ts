import { describe, expect, it } from 'vitest';
import {
  WINTER_BOY_IDLE_KEY,
  WINTER_BOY_WALK_KEY,
  WINTER_EFFECTS,
  WINTER_STILL_FRAME,
  createWinterAnimations,
  createWinterBoyAnimations,
  loadWinterAnimationSheets,
  loadWinterBoySheets,
} from './winterAnimations';
import boyIdleData from '../art/winter-boy-idle.json';
import boyWalkData from '../art/winter-boy-walk.json';

const SCENE_WIDTH = 320;
const SCENE_HEIGHT = 180;
const EFFECT_KEYS = ['winter-snow', 'winter-lights', 'winter-smoke', 'winter-star'];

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
  return { scene: scene as any, sheets, configs, sprites, created };
}

describe('winter effect table', () => {
  it('has the snow, lights, smoke and star effects', () => {
    expect(WINTER_EFFECTS.map((e) => e.key).sort()).toEqual([...EFFECT_KEYS].sort());
  });

  it.each(WINTER_EFFECTS.map((e) => [e.key, e] as const))('%s has its frame size and anchor inside the 320x180 scene', (_key, e) => {
    const left = e.x - e.data.frameWidth / 2;
    const right = e.x + e.data.frameWidth / 2;
    const top = e.y - e.data.frameHeight;
    const bottom = e.y;
    expect(left).toBeGreaterThanOrEqual(0);
    expect(right).toBeLessThanOrEqual(SCENE_WIDTH);
    expect(top).toBeGreaterThanOrEqual(0);
    expect(bottom).toBeLessThanOrEqual(SCENE_HEIGHT);
  });

  it('keeps the still frame at frame 0', () => {
    expect(WINTER_STILL_FRAME).toBe(0);
  });
});

describe('loadWinterAnimationSheets', () => {
  it('loads each effect sheet with the frame size from its json', () => {
    const { scene, sheets } = fakeScene();
    loadWinterAnimationSheets(scene);
    for (const e of WINTER_EFFECTS) {
      const sheet = sheets.find((s) => s.key === e.key);
      expect(sheet, `${e.key} is loaded`).toBeTruthy();
      expect(sheet!.url).toBe(e.url);
      expect(sheet!.config.frameWidth).toBe(e.data.frameWidth);
      expect(sheet!.config.frameHeight).toBe(e.data.frameHeight);
    }
  });

  it('loads the boy idle and walk sheets with the frame size from their json', () => {
    const { scene, sheets } = fakeScene();
    loadWinterBoySheets(scene);
    const idle = sheets.find((s) => s.key === WINTER_BOY_IDLE_KEY);
    const walk = sheets.find((s) => s.key === WINTER_BOY_WALK_KEY);
    expect(idle!.config.frameWidth).toBe(boyIdleData.frameWidth);
    expect(idle!.config.frameHeight).toBe(boyIdleData.frameHeight);
    expect(walk!.config.frameWidth).toBe(boyWalkData.frameWidth);
    expect(walk!.config.frameHeight).toBe(boyWalkData.frameHeight);
  });
});

describe('effect animations', () => {
  it('builds a looping animation over every frame at the json frame rate', () => {
    const { scene, configs } = fakeScene();
    createWinterAnimations(scene, false);
    for (const e of WINTER_EFFECTS) {
      const config = configs.find((c) => c.frames.key === e.key);
      expect(config, `${e.key} has an animation`).toBeTruthy();
      expect(config.frames.range).toEqual({ start: 0, end: e.data.frameCount - 1 });
      expect(config.frameRate).toBe(e.data.fps);
      expect(config.repeat).toBe(-1);
    }
  });

  it('plays every effect sprite when motion is allowed', () => {
    const { scene, sprites } = fakeScene();
    const created = createWinterAnimations(scene, false);
    expect(created).toHaveLength(WINTER_EFFECTS.length);
    for (const sprite of sprites) expect(sprite.played.length).toBeGreaterThan(0);
  });

  it('under reduced motion every effect sprite holds frame 0 and never plays', () => {
    const { scene, sprites } = fakeScene();
    createWinterAnimations(scene, true);
    expect(sprites).toHaveLength(WINTER_EFFECTS.length);
    for (const sprite of sprites) {
      expect(sprite.played).toEqual([]);
      expect(sprite.frame).toBe(WINTER_STILL_FRAME);
    }
  });
});

describe('boy animations', () => {
  it('builds walk and idle animations for every direction at the json frame rates', () => {
    const { scene, configs, created } = fakeScene();
    createWinterBoyAnimations(scene);
    for (const dir of boyIdleData.directions) {
      expect(created.has(`${WINTER_BOY_IDLE_KEY}-${dir}`), `idle ${dir}`).toBe(true);
      expect(created.has(`${WINTER_BOY_WALK_KEY}-${dir}`), `walk ${dir}`).toBe(true);
    }
    const idle = configs.find((c) => c.key === `${WINTER_BOY_IDLE_KEY}-down`);
    const walk = configs.find((c) => c.key === `${WINTER_BOY_WALK_KEY}-down`);
    expect(idle.frameRate).toBe(boyIdleData.fps);
    expect(walk.frameRate).toBe(boyWalkData.fps);
  });

  it('builds each direction from its own row of frames', () => {
    const { scene, configs } = fakeScene();
    createWinterBoyAnimations(scene);
    boyWalkData.directions.forEach((dir, row) => {
      const config = configs.find((c) => c.key === `${WINTER_BOY_WALK_KEY}-${dir}`);
      expect(config.frames.range).toEqual({
        start: row * boyWalkData.framesPerDirection,
        end: row * boyWalkData.framesPerDirection + boyWalkData.framesPerDirection - 1,
      });
    });
  });

  it('creates each boy animation only once', () => {
    const { scene, configs } = fakeScene();
    createWinterBoyAnimations(scene);
    const count = configs.length;
    createWinterBoyAnimations(scene);
    expect(configs.length).toBe(count);
  });
});
