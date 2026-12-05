// @vitest-environment jsdom
import { existsSync, readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createStartLayout, type StartLayout } from './StartLayout';

// Footprint of the start-boy sprite on the 320x180 hero scene (art pixels).
const BOY_LEFT = 80;
const BOY_TOP = 72;
const BOY_W = 48;
const BOY_H = 88;
const SCENE_W = 320;
const SCENE_H = 180;

// The start-boy sprite sheet: four 48x88 frames in one row.
const SPRITE_PATH = join(__dirname, '../art/start-boy.png');
const SPRITE_FRAMES = 4;
// Pixels at least this opaque belong to the boy.
const ALPHA_MIN = 200;
// Enclosed transparent pockets up to this many pixels count as speckle holes.
const SPECK_MAX_PX = 8;

/** True when `el` draws the start-boy sprite, either as an <img> or as a CSS background. */
function drawsStartBoy(el: Element): boolean {
  const src = el.getAttribute('src') ?? '';
  const bg = (el as HTMLElement).style?.backgroundImage ?? '';
  return src.includes('start-boy') || bg.includes('start-boy');
}

function startBoys(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>('*')).filter(drawsStartBoy);
}

/** Pixel width and height of a PNG from its IHDR chunk. */
function pngSize(file: string): { width: number; height: number } {
  const buf = readFileSync(file);
  expect(buf.subarray(1, 4).toString('ascii')).toBe('PNG');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

type Rgba = { width: number; height: number; data: Uint8Array };

/** Decodes a non-interlaced 8-bit RGBA PNG (the format the boy sprite is saved in). */
function decodePng(file: string): Rgba {
  const buf = readFileSync(file);
  expect(buf.subarray(1, 4).toString('ascii')).toBe('PNG');
  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idat: Buffer[] = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const body = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      bitDepth = body[8];
      colorType = body[9];
      interlace = body[12];
    } else if (type === 'IDAT') {
      idat.push(body);
    } else if (type === 'IEND') {
      break;
    }
    pos += 12 + len;
  }
  expect({ bitDepth, colorType, interlace }).toEqual({ bitDepth: 8, colorType: 6, interlace: 0 });

  const raw = inflateSync(Buffer.concat(idat));
  const bpp = 4;
  const stride = width * bpp;
  const out = new Uint8Array(width * height * bpp);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    for (let x = 0; x < stride; x++) {
      const left = x >= bpp ? out[y * stride + x - bpp] : 0;
      const up = y > 0 ? out[(y - 1) * stride + x] : 0;
      const upLeft = y > 0 && x >= bpp ? out[(y - 1) * stride + x - bpp] : 0;
      const cur = raw[src + x];
      let v: number;
      if (filter === 0) {
        v = cur;
      } else if (filter === 1) {
        v = cur + left;
      } else if (filter === 2) {
        v = cur + up;
      } else if (filter === 3) {
        v = cur + ((left + up) >> 1);
      } else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        const pr = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
        v = cur + pr;
      } else {
        throw new Error(`unknown PNG filter ${filter}`);
      }
      out[y * stride + x] = v & 0xff;
    }
  }
  return { width, height, data: out };
}

type Region = { size: number; touchesEdge: boolean };

/** The 4-connected regions of `true` cells in a w x h mask. */
function regions(mask: boolean[], w: number, h: number): Region[] {
  const seen = new Uint8Array(mask.length);
  const out: Region[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    let size = 0;
    let touchesEdge = false;
    const stack = [start];
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      size++;
      const x = i % w;
      const y = (i - x) / w;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touchesEdge = true;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (mask[j] && !seen[j]) {
          seen[j] = 1;
          stack.push(j);
        }
      }
    }
    out.push({ size, touchesEdge });
  }
  return out;
}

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
  it('draws exactly one boy, from the start-boy sprite', () => {
    const { root } = mountStart();
    expect(startBoys(root)).toHaveLength(1);
  });

  it('draws no other boy in code', () => {
    const { root } = mountStart();
    const boy = startBoys(root)[0];
    // The dialogue speaker portrait is UI (the face beside the line), not a boy in the scene.
    const others = Array.from(
      root.querySelectorAll('[class*="boy"], [data-boy], img[src*="boy"], canvas'),
    ).filter((el) => el !== boy && !el.hasAttribute('data-dialogue-portrait'));
    expect(others).toHaveLength(0);
  });

  it('places the start-boy sprite at BOY_LEFT=80, BOY_TOP=72 with size 48x88', () => {
    const { root } = mountStart();
    const boy = startBoys(root)[0];
    expect(boy).toBeDefined();
    expect(px(boy.style.left, 'x')).toBeCloseTo(BOY_LEFT, 6);
    expect(px(boy.style.top, 'y')).toBeCloseTo(BOY_TOP, 6);
    expect(px(boy.style.width, 'x')).toBeCloseTo(BOY_W, 6);
    expect(px(boy.style.height, 'y')).toBeCloseTo(BOY_H, 6);
  });

  it('keeps the boy footprint x 80-128, y 72-160 inside the scene', () => {
    const { root } = mountStart();
    const boy = startBoys(root)[0];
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

  it('the start-boy sheet is four 48x88 frames in one row', () => {
    const { width, height } = pngSize(SPRITE_PATH);
    expect(width / SPRITE_FRAMES).toBe(BOY_W);
    expect(height).toBe(BOY_H);
  });

  it('start-boy.json gives the same frame grid and a frame rate', () => {
    const jsonPath = join(__dirname, '../art/start-boy.json');
    expect(existsSync(jsonPath), 'start-boy.json is missing').toBe(true);
    const data = JSON.parse(readFileSync(jsonPath, 'utf8')) as Record<string, number>;
    expect(data.frameWidth).toBe(BOY_W);
    expect(data.frameHeight).toBe(BOY_H);
    expect(data.frameCount).toBe(SPRITE_FRAMES);
    expect(data.fps).toBeGreaterThan(0);
  });

  it('the old boy-idle sprite files are removed from src/art', () => {
    for (const file of ['boy-idle.webp', 'boy-idle.json', 'boy-idle.prompt.txt']) {
      expect(existsSync(join(__dirname, '../art', file)), `${file} should be removed`).toBe(false);
    }
  });
});

describe('start-boy sprite file', () => {
  it('is one solid character in every frame: no stray pieces, no holes', () => {
    const img = decodePng(SPRITE_PATH);
    const fw = img.width / SPRITE_FRAMES;
    const h = img.height;
    for (let f = 0; f < SPRITE_FRAMES; f++) {
      const opaque: boolean[] = [];
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < fw; x++) {
          opaque.push(img.data[(y * img.width + f * fw + x) * 4 + 3] >= ALPHA_MIN);
        }
      }
      const parts = regions(opaque, fw, h).map((r) => r.size);
      const total = parts.reduce((a, b) => a + b, 0);
      expect(total, `frame ${f} has no boy pixels`).toBeGreaterThan(0);
      const largest = Math.max(...parts);
      expect(total - largest, `frame ${f} has pieces detached from the body`).toBeLessThanOrEqual(
        total * 0.01,
      );
      // A transparent pocket of a few pixels inside the body is a speckle from background removal.
      // Larger pockets are real gaps (such as the space between the staff and the leg) and are allowed.
      const specks = regions(
        opaque.map((o) => !o),
        fw,
        h,
      ).filter((r) => !r.touchesEdge && r.size <= SPECK_MAX_PX).length;
      expect(specks, `frame ${f} has speckle holes inside the body`).toBe(0);
    }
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

// Start screen layout contract (landscape phones and portrait phones).
// jsdom has no layout engine, so these tests read the stylesheets that own the start screen and
// check the rules a browser would apply. Geometry (no navy column, no overlap) is checked in e2e specs.
type CssDecl = [prop: string, value: string];
interface CssRule {
  media: string;
  selectors: string[];
  decls: CssDecl[];
}

function parseDecls(body: string): CssDecl[] {
  const out: CssDecl[] = [];
  for (const part of body.split(';')) {
    const i = part.indexOf(':');
    if (i > 0) out.push([part.slice(0, i).trim(), part.slice(i + 1).trim()]);
  }
  return out;
}

/** Flattens a stylesheet into rules, tagging each with the @media text it sits under. */
function parseCss(css: string, media = ''): CssRule[] {
  const rules: CssRule[] = [];
  let i = 0;
  while (i < css.length) {
    const open = css.indexOf('{', i);
    if (open < 0) break;
    const head = css.slice(i, open).trim();
    let depth = 1;
    let j = open + 1;
    while (j < css.length && depth > 0) {
      if (css[j] === '{') depth++;
      else if (css[j] === '}') depth--;
      j++;
    }
    const body = css.slice(open + 1, j - 1);
    if (head.startsWith('@media')) {
      rules.push(...parseCss(body, head.slice('@media'.length).trim()));
    } else if (!head.startsWith('@')) {
      rules.push({ media, selectors: head.split(',').map((s) => s.trim()), decls: parseDecls(body) });
    }
    i = j;
  }
  return rules;
}

const START_CSS = ['screen.css', 'dialogue.css', 'room.css']
  .map((f) => readFileSync(join(__dirname, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''))
  .join('\n');
const START_RULES = parseCss(START_CSS);

const LANDSCAPE_SHORT = /orientation:\s*landscape/;

/** Declarations for `selector` whose @media matches `media` (or no @media when `media` is undefined). */
function declsFor(selector: string, media?: RegExp): CssDecl[] {
  return START_RULES.filter(
    (r) => r.selectors.includes(selector) && (media ? media.test(r.media) : r.media === ''),
  ).flatMap((r) => r.decls);
}

/** Last value of `prop` for `selector` in the given media, following CSS cascade order. */
function lastValue(selector: string, prop: string, media?: RegExp): string | undefined {
  return declsFor(selector, media)
    .filter(([p]) => p === prop)
    .map(([, v]) => v)
    .pop();
}

/** Flex-grow factor from a `flex` shorthand or `flex-grow` longhand. */
function flexGrow(selector: string, media: RegExp): number | undefined {
  const shorthand = lastValue(selector, 'flex', media);
  if (shorthand !== undefined) return parseFloat(shorthand.split(/\s+/)[0]);
  const grow = lastValue(selector, 'flex-grow', media);
  return grow === undefined ? undefined : parseFloat(grow);
}

describe('start screen at 568x320 (landscape phone)', () => {
  it('the scene is at least as wide as the text column beside it', () => {
    const scene = flexGrow('.start__scene', LANDSCAPE_SHORT);
    const column = flexGrow('.start__panel', LANDSCAPE_SHORT);
    expect(scene).toBeDefined();
    expect(column).toBeDefined();
    // The hero art, not the panel, decides the width: a scene that gets a quarter of the row
    // leaves the rest of the navy row empty around a small hero.
    expect(scene!).toBeGreaterThanOrEqual(column!);
  });

  it('the scene and column sit side by side in the landscape row', () => {
    expect(lastValue('.start__content', 'flex-direction', LANDSCAPE_SHORT)).toBe('row');
  });

  it('the title is never clipped (no overflow hidden on the title region)', () => {
    for (const d of declsFor('.start__title')) {
      if (d[0] === 'overflow' || d[0] === 'overflow-y' || d[0] === 'overflow-x') {
        expect(d[1], `.start__title ${d[0]}`).not.toBe('hidden');
      }
    }
  });

  it('the column never scrolls sideways and nothing in it has a fixed pixel width', () => {
    for (const sel of ['.start__content', '.start__scene', '.start__panel', '.start__title', '.start__button']) {
      for (const [prop, value] of declsFor(sel)) {
        if (prop === 'overflow-x' || prop === 'overflow') {
          expect(value, `${sel} ${prop}`).not.toMatch(/scroll|auto/);
        }
        if (prop === 'width' || prop === 'min-width') {
          expect(value, `${sel} ${prop}`).not.toMatch(/^\d+px$/);
        }
      }
    }
  });
});

describe('start screen hero art stays undistorted and crisp', () => {
  it('the hero keeps its 320:180 aspect ratio and is never stretched', () => {
    expect(lastValue('.start__hero', 'aspect-ratio')).toMatch(/^320\s*\/\s*180$/);
    for (const [prop, value] of declsFor('.start__hero')) {
      if (prop === 'object-fit') expect(value).not.toBe('fill');
      if (prop === 'height') expect(value).toBe('auto');
    }
  });

  it('the hero uses pixelated rendering', () => {
    expect(lastValue('.start__hero', 'image-rendering')).toMatch(/pixelated|crisp-edges/);
  });
});

describe('start screen at 320x568 (portrait phone)', () => {
  it('the base layout stacks the scene above the column', () => {
    expect(lastValue('.start__content', 'flex-direction')).toBe('column');
  });

  it('the row layout only applies in landscape, never in portrait', () => {
    const portraitRows = START_RULES.filter(
      (r) => r.media === '' && r.decls.some(([p, v]) => p === 'flex-direction' && v === 'row'),
    );
    expect(portraitRows.flatMap((r) => r.selectors)).toEqual([]);
  });

  it('the scene keeps a 16:9 minimum height at the phone width', () => {
    expect(lastValue('.start__scene', 'min-height')).toMatch(/9\s*\/\s*16/);
  });
});
