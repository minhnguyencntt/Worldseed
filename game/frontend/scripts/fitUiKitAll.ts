// Validates every UI kit source PNG against UI_KIT_SPEC, then fits and writes all of them.
// Size checks run first so a mismatch writes nothing.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { UI_KIT_SPEC } from '../src/ui-kit/uiKitSpec';
import { decodePng } from '../src/lib/pngDecode';
import { fitUiKit } from './fitUiKit';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const GENERATED_SRC_DIR = resolve(SCRIPT_DIR, '../src/art/ui');
const DEFAULT_OUT_DIR = resolve(SCRIPT_DIR, '../../public/assets/ui');

export async function fitAllUiKit(srcDir: string, outDir: string): Promise<string[]> {
  const decoded: Array<{ name: string; entry: (typeof UI_KIT_SPEC)[number]; img: ReturnType<typeof decodePng> }> =
    [];
  for (const entry of UI_KIT_SPEC) {
    const img = decodePng(new Uint8Array(await readFile(join(srcDir, `${entry.name}.png`))));
    if (img.width !== entry.width || img.height !== entry.height) {
      throw new Error(
        `${entry.name}: expected ${entry.width}x${entry.height}, got ${img.width}x${img.height}`,
      );
    }
    decoded.push({ name: entry.name, entry, img });
  }

  await mkdir(outDir, { recursive: true });
  const names: string[] = [];
  for (const { name, entry, img } of decoded) {
    // fitUiKit already returns encoded PNG bytes
    const fitted = fitUiKit(img, entry);
    await writeFile(join(outDir, `${name}.png`), fitted);
    names.push(name);
  }
  return names;
}

async function main() {
  const [srcDir = GENERATED_SRC_DIR, outDir = DEFAULT_OUT_DIR] = process.argv.slice(2);
  const names = await fitAllUiKit(srcDir, outDir);
  console.log(`fitted ${names.length} UI kit assets`);
}

const isCliMain =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (process.env.VITEST === undefined && isCliMain) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
