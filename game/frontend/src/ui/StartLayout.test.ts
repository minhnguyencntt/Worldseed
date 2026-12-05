// @vitest-environment jsdom
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createStartLayout, type StartLayout } from './StartLayout';

// Footprint of the boy-idle sprite on the 320x180 hero scene (art pixels).
const BOY_LEFT = 80;
const BOY_TOP = 72;
const BOY_W = 48;
const BOY_H = 88;
const SCENE_W = 320;
const SCENE_H = 180;

/** Reads the pixel size of a WebP file from its RIFF header (no pixel data needed). */
function webpSize(file: string): { width: number; height: number } {
  const buf = readFileSync(file);
  expect(buf.toString('ascii', 0, 4)).toBe('RIFF');
  expect(buf.toString('ascii', 8, 12)).toBe('WEBP');
  const chunk = buf.toString('ascii', 12, 16);
  if (chunk === 'VP8X') {
    return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
  }
  if (chunk === 'VP8 ') {
    return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  }
  if (chunk === 'VP8L') {
    const bits = buf.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  throw new Error(`unknown WebP chunk ${chunk}`);
}

/** Converts a percentage style value from the scene overlay back to art pixels. */
function px(percent: string, axis: 'x' | 'y'): number {
  const size = axis === 'x' ? SCENE_W : SCENE_H;
  return (parseFloat(percent) / 100) * size;
}

let layout: StartLayout | undefined;

function mountStart(): StartLayout {
  layout = createStartLayout({
    title: 'WORLDSEED',
    tagline: 'A small world',
    dialogue: 'HELLO THERE.',
    button: 'Start adventure',
    heroAlt: 'The hero scene',
  });
  document.body.replaceChildren(layout.root);
  return layout;
}

beforeEach(() => {
  document.body.replaceChildren();
});

afterEach(() => {
  layout?.destroy();
  layout = undefined;
});

describe('start screen boy', () => {
  it('draws exactly one boy-idle sprite', () => {
    const { root } = mountStart();
    expect(root.querySelectorAll('[data-boy-idle]')).toHaveLength(1);
    expect(root.querySelectorAll('.start__boy-idle')).toHaveLength(1);
  });

  it('draws no other boy in code', () => {
    const { root } = mountStart();
    // The dialogue speaker portrait is UI (the face beside the line), not a boy in the scene.
    const others = root.querySelectorAll(
      '[class*="boy"]:not(.start__boy-idle), [data-boy]:not([data-boy-idle]), img[src*="boy"]:not([data-dialogue-portrait]), canvas',
    );
    expect(others).toHaveLength(0);
  });

  it('places the boy-idle sprite at BOY_LEFT=80, BOY_TOP=72 with size 48x88', () => {
    const { root } = mountStart();
    const boy = root.querySelector<HTMLElement>('[data-boy-idle]');
    expect(boy).not.toBeNull();
    expect(px(boy!.style.left, 'x')).toBeCloseTo(BOY_LEFT, 6);
    expect(px(boy!.style.top, 'y')).toBeCloseTo(BOY_TOP, 6);
    expect(px(boy!.style.width, 'x')).toBeCloseTo(BOY_W, 6);
    expect(px(boy!.style.height, 'y')).toBeCloseTo(BOY_H, 6);
  });

  it('keeps the boy footprint x 80-128, y 72-160 inside the scene', () => {
    const { root } = mountStart();
    const boy = root.querySelector<HTMLElement>('[data-boy-idle]')!;
    const x0 = px(boy.style.left, 'x');
    const y0 = px(boy.style.top, 'y');
    const x1 = x0 + px(boy.style.width, 'x');
    const y1 = y0 + px(boy.style.height, 'y');
    expect(x0).toBeCloseTo(80, 6);
    expect(x1).toBeCloseTo(128, 6);
    expect(y0).toBeCloseTo(72, 6);
    expect(y1).toBeCloseTo(160, 6);
    expect(x1).toBeLessThanOrEqual(SCENE_W);
    expect(y1).toBeLessThanOrEqual(SCENE_H);
  });

  it('uses the boy-idle sprite sheet frame size', async () => {
    const data = (await import('../art/boy-idle.json')).default;
    expect(data.frameWidth).toBe(BOY_W);
    expect(data.frameHeight).toBe(BOY_H);
  });
});

describe('start screen hero scene', () => {
  it('hero-scene.webp is 320x180', () => {
    expect(webpSize(join(__dirname, '../art/hero-scene.webp'))).toEqual({
      width: SCENE_W,
      height: SCENE_H,
    });
  });

  it('the hero image is the 320x180 scene the boy is placed on', () => {
    const { root } = mountStart();
    const hero = root.querySelector<HTMLImageElement>('[data-hero-scene]');
    expect(hero).not.toBeNull();
    expect(hero!.width).toBe(SCENE_W);
    expect(hero!.height).toBe(SCENE_H);
  });

  it('the loaded background is the boy-free hero art', () => {
    const { root } = mountStart();
    const hero = root.querySelector<HTMLImageElement>('[data-hero-scene]')!;
    expect(hero.getAttribute('src')).toMatch(/(^|\/)art\/hero-scene\.webp$/);

    // The scene's own prompt must describe a scene with no boy in it; the boy comes only from the sprite.
    const prompt = readFileSync(join(__dirname, '../art/hero-scene.prompt.txt'), 'utf8');
    expect(prompt).toMatch(/\bno boy\b/i);
    expect(prompt).not.toMatch(/young boy|boy adventurer|brown spiky hair/i);
  });

  it('a public copy of the hero art, if kept, is the same boy-free image the app loads', () => {
    const appCopy = readFileSync(join(__dirname, '../art/hero-scene.webp'));
    const publicCopy = join(__dirname, '../../public/art/hero-scene.webp');
    if (existsSync(publicCopy)) {
      expect(readFileSync(publicCopy).equals(appCopy)).toBe(true);
    }
  });
});
