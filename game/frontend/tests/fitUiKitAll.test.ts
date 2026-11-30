import { describe, it, expect, afterEach } from 'vitest';
import * as fs from 'node:fs/promises';
import * as fsSync from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { decodePng } from '../src/lib/pngDecode';
import { encodePng } from '../src/lib/pngEncode';
import { UI_KIT_SPEC } from '../src/ui-kit/uiKitSpec';
import { fitAllUiKit } from '../scripts/fitUiKitAll';
import { fitUiKit, nearestPaletteColour } from '../scripts/fitUiKit';
import { PALETTE } from '../src/lib/palette';

const list: Array<any> = Array.isArray(UI_KIT_SPEC)
  ? (UI_KIT_SPEC as any)
  : Object.entries(UI_KIT_SPEC as any).map(([k, v]: [string, any]) => ({ ...v, name: v.name ?? k }));

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((d) => fs.rm(d, { recursive: true, force: true })));
});

async function mk() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'fitall-'));
  dirs.push(root);
  const src = path.join(root, 'src');
  const out = path.join(root, 'out');
  await fs.mkdir(src);
  await fs.mkdir(out);
  return { src, out };
}

async function writePng(file: string, w: number, h: number) {
  // Two palette colours, opaque everywhere including the corners.
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const inner = i % w >= 2 && Math.floor(i / w) >= 2;
    const c = inner ? [0x8f, 0x55, 0x28] : [0x2a, 0x16, 0x0d];
    data.set([c[0], c[1], c[2], 255], i * 4);
  }
  await fs.writeFile(file, Buffer.from(encodePng({ width: w, height: h, data })));
}

describe('fitAllUiKit', () => {
  it('fitUiKitAll writes every picture at spec size with transparent corners', async () => {
    const { src, out } = await mk();
    for (const s of list) await writePng(path.join(src, `${s.name}.png`), s.width, s.height);
    const names = await fitAllUiKit(src, out);
    expect(names).toHaveLength(12);
    for (const s of list) {
      const img = decodePng(new Uint8Array(await fs.readFile(path.join(out, `${s.name}.png`))));
      expect(img.width).toBe(s.width);
      expect(img.height).toBe(s.height);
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
    }
  });

  it('fitAllUiKit throws and writes nothing on a wrong-size source', async () => {
    const { src, out } = await mk();
    for (const s of list) {
      const off = s.name === 'panel-normal';
      await writePng(path.join(src, `${s.name}.png`), s.width + (off ? 1 : 0), s.height);
    }
    await expect(fitAllUiKit(src, out)).rejects.toThrow(/panel-normal/);
    expect(await fs.readdir(out)).toHaveLength(0);
  });

  it('fitUiKit snaps off-palette pixels to palette colours', () => {
    const spec = list[0];
    const { width: w, height: h } = spec;
    const data = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) data.set([0x8f, 0x55, 0x28, 255], i * 4);
    data.set([0x2a, 0x16, 0x0d, 255], 0); // corner pixel differs from the fill
    const off = [13, 200, 77];
    const px = (Math.floor(h / 2) * w + Math.floor(w / 2)) * 4;
    data.set([...off, 255], px);
    const out = decodePng(fitUiKit({ width: w, height: h, data }, spec));
    const got = '#' + [0, 1, 2].map((k) => out.data[px + k].toString(16).padStart(2, '0')).join('');
    const near: any = nearestPaletteColour(off[0], off[1], off[2]);
    const hex =
      typeof near === 'string'
        ? near
        : '#' + (Array.isArray(near) ? near : [near.r, near.g, near.b]).map((v: number) => v.toString(16).padStart(2, '0')).join('');
    expect(got).toBe(hex.toLowerCase());
    expect(PALETTE.map((p) => p.toLowerCase())).toContain(got);
    expect(out.data[px + 3]).toBe(255);
  });
});

describe('fitUiKitAll', () => {
  it('fitUiKitCli output dir is game/public/assets/ui', () => {
    // Given the fit CLI source, then its output dir resolves from game/frontend/scripts to ../../public/assets/ui.
    const text = fsSync.readFileSync(path.resolve(__dirname, '../scripts/fitUiKitCli.ts'), 'utf8');
    const m = /OUT_DIR\s*=\s*resolve\(\s*SCRIPT_DIR\s*,\s*'([^']+)'/.exec(text);
    expect(m, 'OUT_DIR is resolved from SCRIPT_DIR').not.toBeNull();
    expect(path.resolve(__dirname, '../scripts', m![1])).toBe(path.resolve(__dirname, '../../public/assets/ui'));
    expect(text).toContain('public/assets/ui');
    expect(text).not.toContain('frontend/public');
  });
});
