import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => {
  class Scene {
    sys: { settings: { key: string } };
    constructor(config?: string | { key: string }) {
      const key = typeof config === 'string' ? config : (config?.key ?? '');
      this.sys = { settings: { key } };
    }
  }
  const Phaser = {
    Scene,
    Scenes: { Events: { SHUTDOWN: 'shutdown', DESTROY: 'destroy' } },
    Scale: { Events: { RESIZE: 'resize' } },
    Math: { Clamp: (v: number, a: number, b: number) => Math.min(Math.max(v, a), b) },
  };
  return { default: Phaser, ...Phaser };
});

function fakeObject(extra: Record<string, unknown> = {}): any {
  const target: any = { destroyed: false, ...extra };
  return new Proxy(target, {
    get(t, prop: string) {
      if (prop in t) return t[prop];
      if (prop === 'destroy') return () => void (t.destroyed = true);
      return () => new Proxy(t, this as ProxyHandler<any>);
    },
    set(t, prop: string, value) {
      t[prop] = value;
      return true;
    },
  });
}

interface SpriteRec {
  key: string;
  createFrame: unknown;
  played: string[];
  frames: unknown[];
}

function makeContext() {
  const sheets: { key: string; config: any }[] = [];
  const anims: { key: string; config: any }[] = [];
  const sprites: SpriteRec[] = [];
  const handlers: { target: string; event: string; fn: unknown }[] = [];
  const emitter = (target: string) => ({
    on: (event: string, fn: unknown) => void handlers.push({ target, event, fn }),
    once: (event: string, fn: unknown) => void handlers.push({ target, event, fn }),
    off: () => {},
  });
  const ctx = {
    load: { image: () => {}, spritesheet: (key: string, _u: string, config: any) => void sheets.push({ key, config }) },
    add: {
      image: (x: number, y: number, key: string) => fakeObject({ x, y, key }),
      sprite: (x: number, y: number, key: string, frame?: unknown) => {
        const rec: SpriteRec = { key, createFrame: frame, played: [], frames: [] };
        sprites.push(rec);
        return fakeObject({
          x,
          y,
          key,
          play: (k: string) => void rec.played.push(k),
          setFrame: (f: unknown) => void rec.frames.push(f),
          setTexture: (_k: string, f: unknown) => void rec.frames.push(f),
          anims: { play: (k: string) => void rec.played.push(k), stop: () => {} },
        });
      },
    },
    anims: {
      create: (config: any) => {
        anims.push({ key: config.key, config });
        return config;
      },
      exists: (key: string) => anims.some((a) => a.key === key),
      generateFrameNumbers: (key: string, cfg: any) => [{ key, ...cfg }],
    },
    textures: { exists: () => true, get: () => ({ setFilter: () => {} }) },
    cameras: { main: fakeObject() },
    scale: Object.assign(emitter('scale'), { width: 640, height: 360, gameSize: { width: 640, height: 360 } }),
    events: emitter('events'),
    sys: { settings: { key: 'room' } },
  };
  return { ctx, sheets, anims, sprites };
}

function stubMotion(reduce: boolean) {
  const mql = {
    matches: reduce,
    media: '(prefers-reduced-motion: reduce)',
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  };
  const matchMedia = vi.fn(() => mql);
  vi.stubGlobal('window', { matchMedia });
  vi.stubGlobal('matchMedia', matchMedia);
}

async function makeScene() {
  vi.resetModules();
  const mod = await import('./RoomScene');
  const scene: any = new mod.RoomScene();
  const rig = makeContext();
  Object.assign(scene, rig.ctx);
  scene.preload();
  scene.create();
  return rig;
}

const artDir = resolve(__dirname, '../art/room');
const readJson = (n: string) => JSON.parse(readFileSync(resolve(artDir, n), 'utf8'));
const SHEETS = [
  { name: 'bird', json: 'bird.json', pattern: /bird/ },
  { name: 'shell glow', json: 'shell-glow.json', pattern: /glow/ },
];

beforeEach(() => stubMotion(false));
afterEach(() => vi.unstubAllGlobals());

describe('room animations module', () => {
  it('exists beside the scene and reads both JSON files instead of hard-coding values', () => {
    const file = resolve(__dirname, 'roomAnimations.ts');
    expect(existsSync(file)).toBe(true);
    const src = readFileSync(file, 'utf8');
    expect(src).toMatch(/bird\.json/);
    expect(src).toMatch(/shell-glow\.json/);
  });

  it('is called from RoomScene', () => {
    const src = readFileSync(resolve(__dirname, 'RoomScene.ts'), 'utf8');
    expect(src).toMatch(/from ['"]\.\/roomAnimations['"]/);
  });
});

describe.each(SHEETS)('$name animation', ({ json, pattern }) => {
  it('loads its sheet with the frame size from the JSON', async () => {
    const data = readJson(json);
    const rig = await makeScene();
    const sheet = rig.sheets.find((s) => pattern.test(s.key));
    expect(sheet).toBeDefined();
    expect(sheet!.config.frameWidth).toBe(data.frameWidth);
    expect(sheet!.config.frameHeight).toBe(data.frameHeight);
  });

  it('is registered as a looping animation using the JSON frame count and rate', async () => {
    const data = readJson(json);
    const rig = await makeScene();
    const anim = rig.anims.find((a) => pattern.test(a.key));
    expect(anim).toBeDefined();
    expect(anim!.config.frameRate).toBe(data.fps);
    expect(anim!.config.repeat).toBe(-1);
    const frames = anim!.config.frames as { start: number; end: number }[];
    expect(frames[0].start).toBe(0);
    expect(frames[0].end).toBe(data.frameCount - 1);
  });

  it('plays on a sprite when motion is allowed', async () => {
    const rig = await makeScene();
    const sprite = rig.sprites.find((s) => pattern.test(s.key));
    expect(sprite).toBeDefined();
    expect(sprite!.played.some((k) => pattern.test(k))).toBe(true);
  });

  it('shows frame 0 and does not play under reduced motion', async () => {
    stubMotion(true);
    const rig = await makeScene();
    const sprite = rig.sprites.find((s) => pattern.test(s.key));
    expect(sprite).toBeDefined();
    expect(sprite!.played).toEqual([]);
    const shown = sprite!.frames.length ? sprite!.frames[sprite!.frames.length - 1] : sprite!.createFrame;
    expect(shown).toBe(0);
  });
});
