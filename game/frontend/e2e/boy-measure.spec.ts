import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TUNIC, BROWN, BOY_IMAGES } from './boy-colours';

const OUT = join(dirname(fileURLToPath(import.meta.url)), 'boy-measurements.json');

type Counts = { tunic: number; brown: number; opaque: number };

test('measure tunic, brown and opaque pixels of the boy images', async ({ page }) => {
  await page.goto('/');

  const counts: Record<string, Counts> = await page.evaluate(
    async ({ images, tunic, brown }) => {
      const load = (src: string) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => reject(new Error(`failed to load ${src}`));
          img.src = src;
        });
      const hsv = (r: number, g: number, b: number) => {
        const rr = r / 255;
        const gg = g / 255;
        const bb = b / 255;
        const mx = Math.max(rr, gg, bb);
        const d = mx - Math.min(rr, gg, bb);
        let h = 0;
        if (d > 0) {
          if (mx === rr) h = ((gg - bb) / d) % 6;
          else if (mx === gg) h = (bb - rr) / d + 2;
          else h = (rr - gg) / d + 4;
          h *= 60;
          if (h < 0) h += 360;
        }
        return { h, s: mx === 0 ? 0 : d / mx, v: mx };
      };
      type R = { hueMin: number; hueMax: number; satMin: number; valMin: number; valMax: number };
      const inRange = (c: { h: number; s: number; v: number }, r: R) =>
        c.h >= r.hueMin && c.h <= r.hueMax && c.s >= r.satMin && c.v >= r.valMin && c.v <= r.valMax;

      const out: Record<string, { tunic: number; brown: number; opaque: number }> = {};
      for (const { key, url } of images) {
        const img = await load(url);
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, 0, 0);
        const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
        let opaque = 0;
        let nTunic = 0;
        let nBrown = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] <= 0) continue;
          opaque++;
          const c = hsv(data[i], data[i + 1], data[i + 2]);
          if (inRange(c, tunic)) nTunic++;
          else if (inRange(c, brown)) nBrown++;
        }
        out[key] = { tunic: nTunic, brown: nBrown, opaque };
      }
      return out;
    },
    { images: BOY_IMAGES.map((i) => ({ ...i })), tunic: TUNIC, brown: BROWN },
  );

  await writeFile(OUT, JSON.stringify(counts, null, 2) + '\n');

  const saved = JSON.parse(readFileSync(OUT, 'utf8')) as Record<string, Counts>;
  for (const { key } of BOY_IMAGES) {
    expect(saved[key], `${key} missing from boy-measurements.json`).toBeDefined();
    for (const field of ['tunic', 'brown', 'opaque'] as const) {
      expect(saved[key][field], `${key}.${field} should be above zero`).toBeGreaterThan(0);
    }
  }
});
