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
