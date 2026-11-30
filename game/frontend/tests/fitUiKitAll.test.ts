import { describe, it, expect, afterEach } from 'vitest';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { decodePng } from '../src/lib/pngDecode';
import { encodePng } from '../src/lib/pngEncode';
import { UI_KIT_SPEC } from '../src/ui-kit/uiKitSpec';
import { fitAllUiKit } from '../scripts/fitUiKitAll';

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
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = 200;
    data[i * 4 + 1] = 100;
    data[i * 4 + 2] = 50;
    data[i * 4 + 3] = 255;
  }
  await fs.writeFile(
    file,
    Buffer.from(
      encodePng({ width: w, height: h, data: data as unknown as Uint8ClampedArray }),
    ),
  );
}

describe('fitAllUiKit', () => {
  it('fitAllUiKit writes PNGs at the spec size with transparent corners from the generated sources', async () => {
    const { out } = await mk();
    const srcDir = path.resolve(__dirname, '../src/art/ui');
    const names = await fitAllUiKit(srcDir, out);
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
    }
  });

  it('fitAllUiKit rejects a wrong-size source', async () => {
    const { src, out } = await mk();
    for (const s of list) {
      const off = s.name === 'panel-normal';
      await writePng(path.join(src, `${s.name}.png`), s.width + (off ? 1 : 0), s.height);
    }
    await expect(fitAllUiKit(src, out)).rejects.toThrow(/panel-normal: expected \d+x\d+, got \d+x\d+/);
    await expect(fs.access(path.join(out, 'panel-normal.png'))).rejects.toThrow();
  });
});
