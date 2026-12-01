import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(here, '../..');
const MAX_BYTES = 300 * 1024;
const IMAGE_EXT = /\.(png|webp|jpe?g)$/i;
const SKIP_DIRS = new Set(['node_modules', 'dist', 'test-results', 'playwright-report', '.vite']);

function listImages(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      out.push(...listImages(path.join(dir, entry.name)));
    } else if (IMAGE_EXT.test(entry.name)) {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

const images = listImages(frontendDir);
const rel = (p: string) => path.relative(frontendDir, p);

describe('art images', () => {
  it('finds the game art', () => {
    expect(images.filter((p) => p.includes(`${path.sep}src${path.sep}art${path.sep}`)).length).toBeGreaterThan(0);
  });

  it('has no image over 300 KB anywhere under game/frontend', () => {
    const tooBig = images
      .map((p) => ({ file: rel(p), bytes: fs.statSync(p).size }))
      .filter((i) => i.bytes > MAX_BYTES)
      .map((i) => `${i.file} (${Math.round(i.bytes / 1024)} KB)`);
    expect(tooBig).toEqual([]);
  });

  it('keeps a .prompt.txt next to every art image in src/art', () => {
    const artDir = path.join(frontendDir, 'src', 'art');
    const missing = images
      .filter((p) => p.startsWith(artDir + path.sep))
      .filter((p) => !fs.existsSync(p.replace(IMAGE_EXT, '.prompt.txt')))
      .map(rel);
    expect(missing).toEqual([]);
  });
});
