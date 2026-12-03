import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  PATCH_MARKER_ANIM_KEY,
  PATCH_MARKER_KEY,
  PATCH_MARKER_STILL_FRAME,
  createPatchMarkerSprite,
  loadPatchMarkerSheet,
} from './gardenAnimations';

// Contract these tests rely on (gardenAnimations.ts):
//  - PATCH_MARKER_KEY: the Phaser key of the arrow sprite sheet (its name contains 'patch-marker').
//  - PATCH_MARKER_ANIM_KEY: the looping animation built from that sheet.
//  - PATCH_MARKER_STILL_FRAME: the frame held under reduced motion.
//  - loadPatchMarkerSheet(scene): loads the sheet with its frame size from patch-marker.json.
//  - createPatchMarkerSprite(scene, x, y, reduceMotion): adds the arrow at x, y, plays the loop
//    (frame count and rate from the json) unless reduced motion holds the still frame instead.

const ASSET_DIR = resolve(__dirname, '../../public/assets/garden');
const data = JSON.parse(readFileSync(resolve(ASSET_DIR, 'patch-marker.json'), 'utf8')) as {
  frameWidth: number;
  frameHeight: number;
  frameCount: number;
  fps: number;
};

interface FakeSprite {
  x: number;
  y: number;
  key: string;
  frame: number;
  origin: [number, number];
  played: string[];
  setOrigin(x?: number, y?: number): FakeSprite;
  setFrame(frame: number): FakeSprite;
  setTexture(key: string, frame?: number): FakeSprite;
  play(key: string): FakeSprite;
}

function makeScene() {
  const anims = new Map<string, { frames: unknown; frameRate: number; repeat: number }>();
  const sheets: { key: string; url: string; config: { frameWidth: number; frameHeight: number } }[] = [];
  const sprites: FakeSprite[] = [];
  const scene = {
    load: {
      spritesheet: vi.fn((key: string, url: string, config: { frameWidth: number; frameHeight: number }) => {
        sheets.push({ key, url, config });
      }),
    },
    add: {
      sprite: vi.fn((x: number, y: number, key: string, frame = 0) => {
        const s: FakeSprite = {
          x,
          y,
          key,
          frame,
          origin: [0.5, 0.5],
          played: [],
          setOrigin(ox = 0.5, oy = ox) {
            s.origin = [ox, oy];
            return s;
          },
          setFrame(f: number) {
            s.frame = f;
            return s;
          },
          setTexture(k: string, f = 0) {
            s.key = k;
            s.frame = f;
            return s;
          },
          play(k: string) {
            s.played.push(k);
            return s;
          },
        };
        sprites.push(s);
        return s;
      }),
    },
    anims: {
      exists: (k: string) => anims.has(k),
      create: vi.fn((c: { key: string; frames: unknown; frameRate: number; repeat: number }) => {
        anims.set(c.key, { frames: c.frames, frameRate: c.frameRate, repeat: c.repeat });
      }),
      generateFrameNumbers: (key: string, range: { start: number; end: number }) => ({ key, ...range }),
    },
  };
  return { scene: scene as unknown as Parameters<typeof loadPatchMarkerSheet>[0], raw: scene, anims, sheets, sprites };
}

describe('arrow sprite sheet asset', () => {
  it('the sheet and its frame data are in the garden assets folder', () => {
    expect(existsSync(resolve(ASSET_DIR, 'patch-marker.png'))).toBe(true);
    expect(existsSync(resolve(ASSET_DIR, 'patch-marker.json'))).toBe(true);
  });

  it('the frame data describes equal frames with a loop', () => {
    expect(data.frameCount).toBeGreaterThan(1);
    expect(data.fps).toBeGreaterThan(0);
    expect(data.frameWidth).toBeGreaterThan(0);
    expect(data.frameHeight).toBeGreaterThan(0);
  });
});

describe('loadPatchMarkerSheet', () => {
  it('loads the arrow sheet under its key with the frame size from its json', () => {
    const { scene, sheets } = makeScene();
    loadPatchMarkerSheet(scene);
    const sheet = sheets.find((s) => s.key === PATCH_MARKER_KEY);
    expect(sheet, 'arrow sheet is loaded').toBeTruthy();
    expect(sheet!.url).toMatch(/patch-marker\.png$/);
    expect(sheet!.config.frameWidth).toBe(data.frameWidth);
    expect(sheet!.config.frameHeight).toBe(data.frameHeight);
  });
});

describe('createPatchMarkerSprite', () => {
  it('adds the arrow at the given point and loops its frames at the json rate', () => {
    const { scene, raw, anims, sprites } = makeScene();
    const arrow = createPatchMarkerSprite(scene, 56, 60, false);
    expect(sprites).toContain(arrow);
    expect(arrow.x).toBe(56);
    expect(arrow.y).toBe(60);
    const anim = anims.get(PATCH_MARKER_ANIM_KEY);
    expect(anim, 'loop animation is registered').toBeTruthy();
    expect(anim!.frameRate).toBe(data.fps);
    expect(anim!.repeat).toBe(-1);
    expect(anim!.frames).toEqual({ key: PATCH_MARKER_KEY, start: 0, end: data.frameCount - 1 });
    expect(raw.anims.create).toHaveBeenCalledTimes(1);
  });

  it('plays the loop when motion is allowed', () => {
    const { scene } = makeScene();
    const arrow = createPatchMarkerSprite(scene, 56, 60, false) as unknown as FakeSprite;
    expect(arrow.played).toContain(PATCH_MARKER_ANIM_KEY);
  });

  it('shows a still frame and plays nothing under reduced motion', () => {
    const { scene } = makeScene();
    const arrow = createPatchMarkerSprite(scene, 56, 60, true) as unknown as FakeSprite;
    expect(arrow.played).toEqual([]);
    expect(arrow.frame).toBe(PATCH_MARKER_STILL_FRAME);
    expect(PATCH_MARKER_STILL_FRAME).toBeGreaterThanOrEqual(0);
    expect(PATCH_MARKER_STILL_FRAME).toBeLessThan(data.frameCount);
  });

  it('registers the loop once however many arrows are added', () => {
    const { scene, raw } = makeScene();
    createPatchMarkerSprite(scene, 56, 60, false);
    createPatchMarkerSprite(scene, 56, 60, false);
    expect(raw.anims.create).toHaveBeenCalledTimes(1);
  });
});
