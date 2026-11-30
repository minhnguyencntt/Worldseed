import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'yaml';
import { decodePng, alphaAt } from './helpers/decodePng';
import { PALETTE } from '../src/lib/palette';
import { ITEM_ICON_SIZE, ITEM_SOURCES } from '../src/art/itemIcons';
import manifestJson from '../../public/assets/worlds/the-boys-room/manifest.json';

type Entry = { id: string; path: string; dimensions?: { width: number; height: number } };
const assets = (manifestJson as { assets: Entry[] }).assets;
const palette = new Set(PALETTE.map((h) => h.toLowerCase()));
const hex = (r: number, g: number, b: number) =>
  '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');

// Item ids that bedroom.yaml mentions in add_item / remove_item events and hasItem conditions.
function bedroomItemIds(): string[] {
  const doc = parse(readFileSync(resolve(process.cwd(), '../src/content/worlds/the-boys-room/scenes/bedroom.yaml'), 'utf8'));
  const ids = new Set<string>();
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (node && typeof node === 'object') {
      for (const [k, v] of Object.entries(node)) {
        if ((k === 'item' || k === 'hasItem') && typeof v === 'string') ids.add(v);
        else walk(v);
      }
    }
  };
  walk(doc);
  return [...ids];
}

function load(id: string) {
  const entry = assets.find((a) => a.id === id);
  expect(entry, `manifest entry ${id}`).toBeDefined();
  const file = resolve(process.cwd(), '..', 'public/assets', entry!.path);
  expect(entry!.path.startsWith('worlds/the-boys-room/items/'), `${id} path under items/`).toBe(true);
  expect(existsSync(file), `file of ${id}`).toBe(true);
  return decodePng(new Uint8Array(readFileSync(file)));
}

function expectCornersTransparent(id: string, png: ReturnType<typeof decodePng>) {
  const { width: w, height: h } = png;
  for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]) {
    expect(alphaAt(png, x, y), `corner ${x},${y} of ${id}`).toBe(0);
  }
}

describe('item icon art', () => {
  it('every bedroom.yaml item has a fitted icon with a manifest entry', () => {
    const ids = bedroomItemIds();
    expect(ids).toContain('dragons-book');
    for (const item of ids) {
      const id = `item/${item}`;
      const png = load(id);
      expect({ width: png.width, height: png.height }, `size of ${id}`).toEqual({ width: ITEM_ICON_SIZE, height: ITEM_ICON_SIZE });
      expectCornersTransparent(id, png);
      expect(ITEM_SOURCES.some((s) => s.id === id), `${id} not procedural`).toBe(false);
    }
    const pic = load('item-picture:dragons-book');
    expectCornersTransparent('item-picture:dragons-book', pic);
    expect(ITEM_SOURCES.some((s) => s.id === 'item-picture:dragons-book')).toBe(false);
  });

  it('opaque pixels of dragons book icon and picture are palette colours', () => {
    for (const id of ['item/dragons-book', 'item-picture:dragons-book']) {
      const png = load(id);
      let opaque = 0;
      for (let i = 0; i < png.data.length; i += 4) {
        if (png.data[i + 3] !== 255) continue;
        opaque++;
        expect(palette.has(hex(png.data[i], png.data[i + 1], png.data[i + 2])), `colour in ${id}`).toBe(true);
      }
      expect(opaque, `${id} has opaque pixels`).toBeGreaterThan(0);
    }
  });
});
