import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const artDir = path.resolve(__dirname, '../src/art');
const portraitPath = path.join(artDir, 'boy-portrait.webp');
const promptPath = path.join(artDir, 'boy-portrait.prompt.txt');
const maxBytes = 300 * 1024;

test.describe('boy portrait art', () => {
  test('portrait file exists under 300 KB with prompt beside it', () => {
    expect(fs.existsSync(portraitPath)).toBe(true);
    expect(fs.existsSync(promptPath)).toBe(true);
    const size = fs.statSync(portraitPath).size;
    expect(size).toBeGreaterThan(0);
    expect(size).toBeLessThan(maxBytes);

    const prompt = fs.readFileSync(promptPath, 'utf8');
    expect(prompt.toLowerCase()).toContain('no text');
    expect(prompt.toLowerCase()).toContain('fantasy pixel art');
    expect(prompt).toContain(
      'brown spiky hair, green tunic, brown backpack with a bedroll, brown boots, wooden walking staff',
    );
  });

  test('portrait is 48x48 with transparent pixels and no baked-in text', async ({ page }) => {
    const prompt = fs.readFileSync(promptPath, 'utf8').toLowerCase();
    // Prompt forbids baked-in text; titles/labels stay as live game text.
    expect(prompt.includes('no text')).toBe(true);

    await page.goto('/');
    const result = await page.evaluate(async () => {
      const img = new Image();
      img.src = '/src/art/boy-portrait.webp';
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('failed to load boy-portrait.webp'));
      });

      const width = img.naturalWidth;
      const height = img.naturalHeight;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, width, height).data;

      let transparent = 0;
      let opaque = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] === 0) transparent += 1;
        else opaque += 1;
      }

      return { width, height, transparent, opaque };
    });

    expect(result.width).toBe(48);
    expect(result.height).toBe(48);
    expect(result.transparent).toBeGreaterThan(0);
    expect(result.opaque).toBeGreaterThan(0);
  });

  test('portrait renders crisp at integer scale without smoothing', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => {
      document.body.innerHTML = '';
      document.body.style.cssText =
        'margin:0;background:#1a2744;display:grid;place-items:center;min-height:100vh;';
      const img = document.createElement('img');
      img.id = 'portrait';
      img.src = '/src/art/boy-portrait.webp';
      img.width = 192;
      img.height = 192;
      img.alt = 'boy portrait';
      img.style.cssText =
        'image-rendering: pixelated; image-rendering: crisp-edges; width: 192px; height: 192px;';
      document.body.appendChild(img);
    });

    const portrait = page.locator('#portrait');
    await expect(portrait).toBeVisible();
    const box = await portrait.boundingBox();
    expect(box?.width).toBe(192);
    expect(box?.height).toBe(192);

    const rendering = await portrait.evaluate((el) => getComputedStyle(el).imageRendering);
    expect(['pixelated', 'crisp-edges']).toContain(rendering);
  });
});
