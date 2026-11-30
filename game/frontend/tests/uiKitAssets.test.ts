import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { decodePng } from '../src/lib/pngDecode';
import { readPngSize } from '../src/lib/pngEncode';
import { UI_KIT_SPEC } from '../src/ui-kit/uiKitSpec';

const list: Array<any> = Array.isArray(UI_KIT_SPEC)
  ? (UI_KIT_SPEC as any)
  : Object.entries(UI_KIT_SPEC as any).map(([k, v]: [string, any]) => ({ ...v, name: v.name ?? k }));

const load = (name: string) =>
  decodePng(new Uint8Array(fs.readFileSync(path.resolve(__dirname, '../public/assets/ui', `${name}.png`))));

describe('ui kit assets', () => {
  it('lists 12 spec entries', () => {
    expect(list).toHaveLength(12);
  });

  describe.each(list.map((e) => [e.name, e]))('%s', (_name, spec) => {
    it('committed ui kit PNG has the UI_KIT_SPEC width and height', () => {
      const bytes = new Uint8Array(fs.readFileSync(path.resolve(__dirname, '../public/assets/ui', `${spec.name}.png`)));
      const size = readPngSize(bytes);
      expect(size.width).toBe(spec.width);
      expect(size.height).toBe(spec.height);
    });

    it('committed ui kit PNG corners are fully transparent', () => {
      const img = load(spec.name);
      const a = (x: number, y: number) => img.data[(y * img.width + x) * 4 + 3];
      expect(a(0, 0)).toBe(0);
      expect(a(img.width - 1, 0)).toBe(0);
      expect(a(0, img.height - 1)).toBe(0);
      expect(a(img.width - 1, img.height - 1)).toBe(0);
    });

    it('committed ui kit PNG has more than one colour', () => {
      const img = load(spec.name);
      const seen = new Set<number>();
      for (let i = 0; i < img.width * img.height; i++) {
        const o = i * 4;
        seen.add(((img.data[o] << 24) | (img.data[o + 1] << 16) | (img.data[o + 2] << 8) | img.data[o + 3]) >>> 0);
      }
      expect(seen.size).toBeGreaterThan(1);
    });
  });

  describe.each(list.filter((e) => /^(panel|button)-/.test(e.name)).map((e) => [e.name, e]))('%s', (_n, spec) => {
    it('each panel and button entry has equal nine-slice border widths on all four sides', () => {
      const b = spec.border ?? spec.nineSlice ?? spec.slice;
      expect(b).toBeDefined();
      if (typeof b === 'number') return;
      const { left, right, top, bottom } = b;
      expect(right).toBe(left);
      expect(top).toBe(left);
      expect(bottom).toBe(left);
    });
  });
});
