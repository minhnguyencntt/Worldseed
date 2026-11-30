import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseManifest } from '@game/assets/manifest';
import { planPreload } from '@game/engine/planPreload';
import { decodePng, alphaAt } from './helpers/decodePng';
import { PALETTE } from '../src/lib/palette';
import manifestJson from '../../public/assets/worlds/the-boys-room/manifest.json';

const IDS = ['toy-chest', 'wardrobe', 'nightstand', 'backpack'];
const palette = new Set(PALETTE.map((h) => h.toLowerCase()));
const hex = (r: number, g: number, b: number) =>
  '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');

type Entry = {
  id: string; path: string;
  dimensions: { width: number; height: number };
  interactionBounds?: { x: number; y: number; width: number; height: number };
};

describe('room furniture art', () => {
  it('new furniture art matches manifest, is transparent and palette-only', () => {
    const assets = (manifestJson as { assets: Entry[] }).assets;
    for (const id of IDS) {
      // Given the manifest entry of the object
      const entry = assets.find((a) => a.id === `objects/${id}`);
      expect(entry, `manifest entry for ${id}`).toBeDefined();
      if (!entry) continue;
      const file = fileURLToPath(new URL(`../../public/assets/${entry.path}`, import.meta.url));
      const png = decodePng(new Uint8Array(readFileSync(file)));

      // Then the PNG size and interaction bounds equal the manifest dimensions
      expect({ width: png.width, height: png.height }, `size of ${id}`).toEqual(entry.dimensions);
      expect(entry.interactionBounds?.width, `bounds width of ${id}`).toBe(entry.dimensions.width);
      expect(entry.interactionBounds?.height, `bounds height of ${id}`).toBe(entry.dimensions.height);

      // And the four corners are transparent and every opaque pixel is a palette colour
      const { width: w, height: h } = png;
      for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]) {
        expect(alphaAt(png, x, y), `corner ${x},${y} of ${id}`).toBe(0);
      }
      for (let i = 0; i < png.data.length; i += 4) {
        if (png.data[i + 3] === 0) continue;
        expect(palette.has(hex(png.data[i], png.data[i + 1], png.data[i + 2])), `colour in ${id}`).toBe(true);
      }
    }
  });

  it('planPreload reports none of the four new objects as unknown', () => {
    const parsed = parseManifest(manifestJson);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const scene = {
      id: 'bedroom', title: 'x', dialogue: [],
      objects: IDS.map((id) => ({ id, name: id, description: id, asset: `objects/${id}`, actions: [] })),
    };
    const plan = planPreload(scene as never, parsed.data);
    for (const id of IDS) {
      expect(plan.unknown).not.toContain(`objects/${id}`);
      expect(plan.load).toContain(`objects/${id}`);
    }
  });
});
