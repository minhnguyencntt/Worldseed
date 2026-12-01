import { test, expect } from '@playwright/test';

// The three images that show the protagonist, as served by Vite.
const BOY_IMAGES = [
  { name: 'room idle sheet', url: '/src/art/boy/boy-idle.webp' },
  { name: 'start-screen boy sprite', url: '/src/art/boy-idle.webp' },
  { name: 'dialogue portrait', url: '/src/art/boy-portrait.webp' },
] as const;

// Only pixels at least this opaque are counted.
const ALPHA_MIN = 200;

// Forest-green tunic (HSV: hue in degrees, saturation and value 0..1).
const TUNIC = { hueMin: 70, hueMax: 160, satMin: 0.25, valMin: 0.2, valMax: 0.85 };
// Brown hair, headband, belt and boots.
const BROWN = { hueMin: 10, hueMax: 45, satMin: 0.3, valMin: 0.15, valMax: 0.75 };

// Minimum number of classified pixels per image (the portrait is only 48x48).
const MIN_TUNIC_PIXELS = 20;
const MIN_BROWN_PIXELS = 40;

// Max Euclidean RGB distance between the mean tunic colours of any two images.
const MAX_TUNIC_DISTANCE = 60;

type Stats = {
  opaque: number;
  tunic: number;
  brown: number;
  tunicMean: [number, number, number];
};

test.describe('boy consistency across images', () => {
  test('room sheet, start sprite and portrait all show the green tunic and brown hair', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto('/');

    const stats: Record<string, Stats> = await page.evaluate(
      async ({ images, alphaMin, tunic, brown }) => {
        const load = (src: string) =>
          new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error(`failed to load ${src}`));
            img.src = src;
          });
        const hsv = (r: number, g: number, b: number) => {
          const mx = Math.max(r, g, b) / 255;
          const mn = Math.min(r, g, b) / 255;
          const d = mx - mn;
          let h = 0;
          if (d > 0) {
            const rr = r / 255;
            const gg = g / 255;
            const bb = b / 255;
            if (mx === rr) h = ((gg - bb) / d) % 6;
            else if (mx === gg) h = (bb - rr) / d + 2;
            else h = (rr - gg) / d + 4;
            h *= 60;
            if (h < 0) h += 360;
          }
          return { h, s: mx === 0 ? 0 : d / mx, v: mx };
        };
        const inRange = (
          c: { h: number; s: number; v: number },
          r: { hueMin: number; hueMax: number; satMin: number; valMin: number; valMax: number },
        ) =>
          c.h >= r.hueMin &&
          c.h <= r.hueMax &&
          c.s >= r.satMin &&
          c.v >= r.valMin &&
          c.v <= r.valMax;

        const out: Record<string, Stats> = {};
        for (const { name, url } of images) {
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
          const sum = [0, 0, 0];
          for (let i = 0; i < data.length; i += 4) {
            if (data[i + 3] < alphaMin) continue;
            opaque++;
            const c = hsv(data[i], data[i + 1], data[i + 2]);
            if (inRange(c, tunic)) {
              nTunic++;
              sum[0] += data[i];
              sum[1] += data[i + 1];
              sum[2] += data[i + 2];
            } else if (inRange(c, brown)) {
              nBrown++;
            }
          }
          const n = Math.max(nTunic, 1);
          out[name] = {
            opaque,
            tunic: nTunic,
            brown: nBrown,
            tunicMean: [sum[0] / n, sum[1] / n, sum[2] / n],
          };
        }
        return out;
      },
      { images: BOY_IMAGES.map((i) => ({ ...i })), alphaMin: ALPHA_MIN, tunic: TUNIC, brown: BROWN },
    );

    for (const { name } of BOY_IMAGES) {
      const s = stats[name];
      expect(s.opaque, `${name}: should have opaque pixels`).toBeGreaterThan(0);
      expect(
        s.tunic,
        `${name}: forest-green tunic pixels ${s.tunic} below ${MIN_TUNIC_PIXELS}`,
      ).toBeGreaterThanOrEqual(MIN_TUNIC_PIXELS);
      expect(
        s.brown,
        `${name}: brown hair/boot pixels ${s.brown} below ${MIN_BROWN_PIXELS}`,
      ).toBeGreaterThanOrEqual(MIN_BROWN_PIXELS);
    }

    for (let i = 0; i < BOY_IMAGES.length; i++) {
      for (let j = i + 1; j < BOY_IMAGES.length; j++) {
        const a = BOY_IMAGES[i].name;
        const b = BOY_IMAGES[j].name;
        const ma = stats[a].tunicMean;
        const mb = stats[b].tunicMean;
        const dist = Math.hypot(ma[0] - mb[0], ma[1] - mb[1], ma[2] - mb[2]);
        expect(
          dist,
          `tunic colour of ${a} (${ma.map(Math.round)}) vs ${b} (${mb.map(Math.round)}) differs by ${dist.toFixed(1)}`,
        ).toBeLessThanOrEqual(MAX_TUNIC_DISTANCE);
      }
    }

    expect(errors, `console errors: ${errors.join(' | ')}`).toEqual([]);
  });
});
