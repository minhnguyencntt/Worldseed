import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { decodePng } from '../src/lib/pngDecode';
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
    it('each fitted asset has its exact spec width and height', () => {
      const img = load(spec.name);
      expect(img.width).toBe(spec.width);
      expect(img.height).toBe(spec.height);
    });

    it('each fitted asset has alpha 0 in its four corner pixels', () => {
      const img = load(spec.name);
      const a = (x: number, y: number) => img.data[(y * img.width + x) * 4 + 3];
      expect(a(0, 0)).toBe(0);
      expect(a(img.width - 1, 0)).toBe(0);
      expect(a(0, img.height - 1)).toBe(0);
      expect(a(img.width - 1, img.height - 1)).toBe(0);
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
