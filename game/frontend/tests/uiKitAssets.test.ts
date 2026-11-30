import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { decodePng } from '../src/lib/pngDecode';
import { readPngSize } from '../src/lib/pngEncode';
import { PALETTE } from '../src/lib/palette';
import { UI_KIT_SPEC } from '../src/ui-kit/uiKitSpec';

const list: Array<any> = Array.isArray(UI_KIT_SPEC)
  ? (UI_KIT_SPEC as any)
  : Object.entries(UI_KIT_SPEC as any).map(([k, v]: [string, any]) => ({ ...v, name: v.name ?? k }));

const load = (name: string) =>
  decodePng(new Uint8Array(fs.readFileSync(path.resolve(__dirname, '../../public/assets/ui', `${name}.png`))));

describe('ui kit assets', () => {
  it('lists 12 spec entries', () => {
    expect(list).toHaveLength(12);
  });

  describe.each(list.map((e) => [e.name, e]))('%s', (_name, spec) => {
    it('committed PNGs match spec size, corners and colours', () => {
      const bytes = new Uint8Array(fs.readFileSync(path.resolve(__dirname, '../../public/assets/ui', `${spec.name}.png`)));
      const size = readPngSize(bytes);
      expect(size.width).toBe(spec.width);
      expect(size.height).toBe(spec.height);
      const img = load(spec.name);
      const a = (x: number, y: number) => img.data[(y * img.width + x) * 4 + 3];
      expect(a(0, 0)).toBe(0);
      expect(a(img.width - 1, 0)).toBe(0);
      expect(a(0, img.height - 1)).toBe(0);
      expect(a(img.width - 1, img.height - 1)).toBe(0);
      const seen = new Set<string>();
      for (let i = 0; i < img.width * img.height; i++) {
        const o = i * 4;
        if (img.data[o + 3] > 0) seen.add(`${img.data[o]},${img.data[o + 1]},${img.data[o + 2]}`);
      }
      expect(seen.size).toBeGreaterThan(1);
    });

    it('committed PNG colours are palette colours', () => {
      const img = load(spec.name);
      const allowed = new Set(PALETTE.map((h) => h.toLowerCase()));
      const bad = new Set<string>();
      for (let i = 0; i < img.width * img.height; i++) {
        const o = i * 4;
        if (img.data[o + 3] === 0) continue;
        const hex = '#' + [0, 1, 2].map((k) => img.data[o + k].toString(16).padStart(2, '0')).join('');
        if (!allowed.has(hex)) bad.add(hex);
      }
      expect([...bad]).toEqual([]);
    });
  });

  describe('provenance', () => {
    it('provenance lists every picture as image-generation', () => {
      const dir = path.resolve(__dirname, '../src/art/ui');
      const prov = JSON.parse(fs.readFileSync(path.join(dir, 'provenance.json'), 'utf8'));
      expect(Object.keys(prov).sort()).toEqual(list.map((e) => e.name).sort());
      for (const spec of list) {
        const entry = prov[spec.name];
        expect(entry.tool).toBe('image-generation');
        expect(typeof entry.prompt).toBe('string');
        expect(entry.prompt.length).toBeGreaterThan(0);
        expect(entry.size).toEqual([spec.width, spec.height]);
        expect(fs.existsSync(path.join(dir, `${spec.name}.png`))).toBe(true);
      }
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

describe('uiKitAssets', () => {
  const dir = path.resolve(__dirname, '../../public/assets/ui');

  it('serves every UI_KIT_SPEC png from game/public/assets/ui', () => {
    // Given the 12 UI_KIT_SPEC names, when each file is read from game/public/assets/ui,
    // then it has the PNG signature, decodes, and holds more than one distinct RGBA value.
    expect(list).toHaveLength(12);
    for (const spec of list) {
      const file = path.join(dir, `${spec.name}.png`);
      expect(fs.existsSync(file), `${spec.name}.png exists`).toBe(true);
      const bytes = new Uint8Array(fs.readFileSync(file));
      expect(Array.from(bytes.slice(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      const img = decodePng(bytes);
      const seen = new Set<string>();
      for (let i = 0; i < img.width * img.height; i++) seen.add(Array.from(img.data.slice(i * 4, i * 4 + 4)).join(','));
      expect(seen.size, `${spec.name} distinct RGBA`).toBeGreaterThan(1);
    }
  });

  it('old frontend ui folder is gone', () => {
    expect(fs.existsSync(path.resolve(__dirname, '../public/assets/ui'))).toBe(false);
  });
});
