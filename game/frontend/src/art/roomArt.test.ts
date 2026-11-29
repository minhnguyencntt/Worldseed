// UNIT-1064 (REQ-517): fitted room PNGs have exact sizes, transparent corners and a matching manifest.
// Runs runFitSprites with a fake IO (reads real source PNGs, writes to a temp dir); no app, network or server.

import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runFitSprites, type FitJob, type FitSpritesIo } from '../../scripts/fitSprites';
import { decodePng } from '../lib/pngDecode';
import { ROOM_BACKGROUND_SIZE, ROOM_OBJECT_SIZES } from '../layout/roomLayout';
import { findMissingAssetPaths } from '../../../src/assets/loaders/manifestLoader';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..', '..', '..');
const frontendRoot = join(here, '..', '..');
const assetsRoot = join(repoRoot, 'game', 'public', 'assets');
const manifestPath = join(assetsRoot, 'worlds', 'the-boys-room', 'manifest.json');

const jobs = JSON.parse(readFileSync(join(frontendRoot, 'scripts', 'room-fit-jobs.json'), 'utf8')) as FitJob[];
const BACKGROUND_ID = 'room/background';

let tmp = '';
const fitted = new Map<string, ReturnType<typeof decodePng>>();

const listFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? listFiles(full) : [relative(assetsRoot, full)];
  });

beforeAll(async () => {
  tmp = mkdtempSync(join(tmpdir(), 'room-art-'));
  const io: FitSpritesIo = {
    async readImage(p) {
      return decodePng(readFileSync(join(repoRoot, p)));
    },
    async writeFile(p, bytes) {
      const abs = join(tmp, p);
      await mkdir(dirname(abs), { recursive: true });
      await writeFile(abs, bytes);
    },
    async readText(p) {
      return readFileSync(join(repoRoot, p), 'utf8');
    },
    async writeText() {},
  };
  await runFitSprites(jobs, io);
  for (const job of jobs) {
    fitted.set(job.id, decodePng(readFileSync(join(tmp, 'game/public/assets', job.outputPath))));
  }
});

afterAll(() => {
  if (tmp) rmSync(tmp, { recursive: true, force: true });
});

const expectedSize = (id: string) => (id === BACKGROUND_ID ? ROOM_BACKGROUND_SIZE : ROOM_OBJECT_SIZES[id]);

describe('room art (REQ-517)', () => {
  it('fitted room PNGs match their jobs', () => {
    // Given the jobs in room-fit-jobs.json, When runFitSprites fits them,
    // Then each PNG width/height equals the job size, which equals the ROOM_* constant.
    expect(jobs.length).toBeGreaterThan(0);
    for (const job of jobs) {
      const want = expectedSize(job.id);
      expect(want, `ROOM_* size for ${job.id}`).toBeDefined();
      expect(job.size, `job size ${job.id}`).toEqual(want);
      const png = fitted.get(job.id)!;
      expect({ w: png.width, h: png.height }, job.id).toEqual({ w: want!.width, h: want!.height });
    }
  });

  it('corners are transparent for sprites and opaque for the background', () => {
    // Given fitted PNGs, When the four corner pixels are read,
    // Then non-background jobs have alpha 0 and the background has alpha 255.
    for (const job of jobs) {
      const png = fitted.get(job.id)!;
      const { width: w, height: h } = png;
      const corners: Array<[number, number]> = [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]];
      for (const [x, y] of corners) {
        const alpha = png.data[(y * w + x) * 4 + 3];
        expect(alpha, `${job.id} alpha at (${x},${y})`).toBe(job.id === BACKGROUND_ID ? 255 : 0);
      }
    }
  });

  it('manifest lists room ids with fitted dimensions and keeps the boy sheet', () => {
    // Given the committed manifest.json, When room ids and the boy sheet are read,
    // Then dimensions match the jobs, no file is missing and character:boy-sheet is 416x48 with 13 frames and four clips.
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
      assets: Array<{ id: string; path: string; dimensions?: { width: number; height: number }; frames?: { frameCount: number }; animations?: Record<string, unknown> }>;
    };
    for (const job of jobs) {
      const entry = manifest.assets.find((a) => a.id === job.id);
      expect(entry, `manifest entry ${job.id}`).toBeDefined();
      expect(entry!.dimensions, job.id).toEqual(job.size);
    }
    expect(findMissingAssetPaths(manifest as never, listFiles(assetsRoot))).toEqual([]);
    const boy = manifest.assets.find((a) => a.id === 'character:boy-sheet');
    expect(boy?.dimensions).toEqual({ width: 416, height: 48 });
    expect(boy?.frames?.frameCount).toBe(13);
    expect(Object.keys(boy?.animations ?? {}).sort()).toEqual(['idle', 'interact', 'walk-left', 'walk-right']);
  });
});
