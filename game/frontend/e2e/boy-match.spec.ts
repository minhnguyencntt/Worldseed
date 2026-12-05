import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const artDir = path.resolve(__dirname, '../src/art');
const charactersPath = path.join(artDir, 'characters.md');
const portraitPromptPath = path.join(artDir, 'boy-portrait.prompt.txt');
const heroPromptPath = path.join(artDir, 'hero-scene.prompt.txt');
const portraitImagePath = path.join(artDir, 'boy-portrait.webp');
const heroImagePath = path.join(artDir, 'hero-scene.webp');

function readRequired(file: string, what: string): string {
  if (!fs.existsSync(file)) {
    throw new Error(`Missing ${what}: ${file}`);
  }
  return fs.readFileSync(file, 'utf8');
}

function readBoyDescription(): string {
  const md = readRequired(charactersPath, 'characters.md');
  const lines = md.split(/\r?\n/);
  const start = lines.findIndex((l) => /^##\s+Boy\s*$/i.test(l));
  if (start < 0) throw new Error(`characters.md has no "## Boy" section: ${charactersPath}`);
  const body: string[] = [];
  for (let i = start + 1; i < lines.length; i++) {
    if (/^#{1,6}\s/.test(lines[i])) break;
    body.push(lines[i]);
  }
  const description = body.join('\n').trim();
  if (!description) throw new Error(`characters.md "## Boy" section is empty: ${charactersPath}`);
  return description;
}

test.describe('boy match evidence', () => {
  test('portrait prompt contains the boy description word for word; hero scene prompt has no boy', () => {
    const description = readBoyDescription();
    const portraitPrompt = readRequired(portraitPromptPath, 'portrait prompt file');
    const heroPrompt = readRequired(heroPromptPath, 'hero scene prompt file');

    expect(
      portraitPrompt.includes(description),
      `boy-portrait.prompt.txt must contain the boy description from characters.md: "${description}"`,
    ).toBe(true);
    // The hero background is boy-free; the animated start-boy sprite is the only boy on the start screen.
    expect(
      heroPrompt.includes(description),
      `hero-scene.prompt.txt must not contain the boy description: "${description}"`,
    ).toBe(false);
    expect(heroPrompt).toMatch(/\bno boy\b/i);
  });

  test('saves a side-by-side image of the portrait and hero scene', async ({ page }, testInfo) => {
    readRequired(portraitImagePath, 'portrait image');
    readRequired(heroImagePath, 'hero scene image');

    await page.goto('/');
    const dataUrl = await page.evaluate(async () => {
      const load = (src: string) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => reject(new Error(`failed to load ${src}`));
          img.src = src;
        });
      const portrait = await load('/src/art/boy-portrait.webp');
      const hero = await load('/src/art/hero-scene.webp');

      const scale = 4;
      const gap = 16;
      const h = Math.max(portrait.naturalHeight, hero.naturalHeight) * scale;
      const canvas = document.createElement('canvas');
      canvas.width = (portrait.naturalWidth + hero.naturalWidth) * scale + gap;
      canvas.height = h;
      const ctx = canvas.getContext('2d')!;
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = '#1B2B38';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(
        portrait,
        0,
        0,
        portrait.naturalWidth * scale,
        portrait.naturalHeight * scale,
      );
      ctx.drawImage(
        hero,
        portrait.naturalWidth * scale + gap,
        0,
        hero.naturalWidth * scale,
        hero.naturalHeight * scale,
      );
      return canvas.toDataURL('image/png');
    });

    const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
    const outFile = testInfo.outputPath('boy-match.png');
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    fs.writeFileSync(outFile, Buffer.from(base64, 'base64'));

    expect(fs.existsSync(outFile)).toBe(true);
    expect(fs.statSync(outFile).size).toBeGreaterThan(0);
    await testInfo.attach('boy-match', { path: outFile, contentType: 'image/png' });
  });
});
