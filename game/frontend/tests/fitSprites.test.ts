import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  runFitSprites,
  type FitJob,
  type FitManifest,
  type FitSpritesIo,
  type RgbaImage,
} from '../scripts/fitSprites';
import { decodePng } from '../src/lib/pngDecode';

// In-memory io only: source PNG bytes are read from disk once, every write goes into a map.
// Vitest runs from game/frontend, so the repo root is two levels up. Paths handed to io are
// repo-relative, exactly as runFitSprites builds them (see ASSETS_ROOT and the jobs file).
const REPO_ROOT = resolve(process.cwd(), '..', '..');
const JOBS_PATH = 'game/frontend/scripts/boy-fit-jobs.json';
const MANIFEST_PATH = 'game/public/assets/worlds/the-boys-room/manifest.json';
const SHEET_OUT = 'game/public/assets/worlds/the-boys-room/characters/boy-sheet.png';
const PORTRAIT_OUT = 'game/public/assets/worlds/the-boys-room/characters/boy-portrait.png';

const BOY_SHEET_ID = 'character:boy-sheet';
const BOY_PORTRAIT_ID = 'character:boy-portrait';
const CLIP_NAMES = ['idle', 'walk-left', 'walk-right', 'interact'];

const jobs = JSON.parse(readFileSync(resolve(REPO_ROOT, JOBS_PATH), 'utf8')) as FitJob[];
const startingManifestText = readFileSync(resolve(REPO_ROOT, MANIFEST_PATH), 'utf8');
const startingManifest = JSON.parse(startingManifestText) as FitManifest;

function sourceImages(): Map<string, RgbaImage> {
  const images = new Map<string, RgbaImage>();
  for (const job of jobs) {
    const bytes = new Uint8Array(readFileSync(resolve(REPO_ROOT, job.inputPath)));
    images.set(job.inputPath, decodePng(bytes) as RgbaImage);
  }
  return images;
}

type StubbedIo = FitSpritesIo & {
  written: Map<string, Uint8Array>;
  texts: Map<string, string>;
};

function stubbedIo(images: Map<string, RgbaImage>, manifestText: string): StubbedIo {
  const written = new Map<string, Uint8Array>();
  const texts = new Map<string, string>();
  return {
    written,
    texts,
    async readImage(p) {
      const image = images.get(p);
      if (!image) throw new Error(`no in-memory source image for ${p}`);
      return image;
    },
    async writeFile(p, bytes) {
      written.set(p, bytes);
    },
    async readText(p) {
      if (p !== MANIFEST_PATH) throw new Error(`no in-memory text for ${p}`);
      return manifestText;
    },
    async writeText(p, s) {
      texts.set(p, s);
    },
  };
}

describe('boy fit jobs (scripts/boy-fit-jobs.json) with stubbed io', () => {
  it('writes the boy sheet and the boy portrait PNGs and keeps manifest ids, frame size 32x48 with frameCount 13, and clip names unchanged', async () => {
    const io = stubbedIo(sourceImages(), startingManifestText);

    await runFitSprites(jobs, io);

    expect([...io.written.keys()], 'written paths').toEqual(expect.arrayContaining([SHEET_OUT, PORTRAIT_OUT]));

    const mergedText = io.texts.get(MANIFEST_PATH);
    expect(mergedText, 'manifest was written back').toBeDefined();
    const merged = JSON.parse(mergedText as string) as FitManifest;

    expect(merged.assets.map((a) => a.id), 'manifest ids').toEqual(startingManifest.assets.map((a) => a.id));

    const startingSheet = startingManifest.assets.find((a) => a.id === BOY_SHEET_ID);
    const mergedSheet = merged.assets.find((a) => a.id === BOY_SHEET_ID);
    expect(mergedSheet?.frames?.frameWidth, 'sheet frameWidth').toBe(32);
    expect(mergedSheet?.frames?.frameHeight, 'sheet frameHeight').toBe(48);
    expect(mergedSheet?.frames?.frameCount, 'sheet frameCount').toBe(13);
    expect(mergedSheet?.frames).toEqual(startingSheet?.frames);

    const startingClips = Object.keys(startingSheet?.animations ?? {}).sort();
    const mergedClips = Object.keys(mergedSheet?.animations ?? {}).sort();
    expect(startingClips, 'starting clip names').toEqual([...CLIP_NAMES].sort());
    expect(mergedClips, 'merged clip names').toEqual(startingClips);

    const mergedPortrait = merged.assets.find((a) => a.id === BOY_PORTRAIT_ID);
    expect(mergedPortrait, 'portrait entry kept in manifest').toBeDefined();
  });
});
