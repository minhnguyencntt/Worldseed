import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseManifest } from '@game/assets/manifest';
import { ROOM_OBJECT_SIZES, ROOM_BACKGROUND_SIZE } from '../src/layout/roomLayout';
import { ART_SOURCES } from '../src/art/sources';

type Job = { id: string; size: { width: number; height: number } };

const readJson = (rel: string): unknown =>
  JSON.parse(readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8'));

const jobs = readJson('../scripts/room-fit-jobs.json') as Job[];
const manifestResult = parseManifest(
  readJson('../../public/assets/worlds/the-boys-room/manifest.json'),
);

describe('room art', () => {
  it('every room object has a fit job and manifest entry of its size', () => {
    // Given the shared sizes, the room fit jobs and the parsed manifest
    expect(manifestResult.ok).toBe(true);
    if (!manifestResult.ok) return;
    const assets = manifestResult.data.assets;
    const ids = Object.keys(ROOM_OBJECT_SIZES);
    expect(ids).toHaveLength(15);

    // Then each id has a job and a manifest entry whose size equals ROOM_OBJECT_SIZES
    for (const id of ids) {
      const size = ROOM_OBJECT_SIZES[id];
      const job = jobs.find((j) => j.id === id);
      expect(job, `job for ${id}`).toBeDefined();
      expect(job?.size, `job size for ${id}`).toEqual(size);
      const entry = assets.find((a) => a.id === id);
      expect(entry, `manifest entry for ${id}`).toBeDefined();
      expect(entry?.dimensions, `manifest dimensions for ${id}`).toEqual(size);
    }

    // And the background job equals ROOM_BACKGROUND_SIZE
    const background = jobs.find((j) => /background/.test(j.id));
    expect(background, 'background job').toBeDefined();
    expect(background?.size).toEqual(ROOM_BACKGROUND_SIZE);
  });

  it('ART_SOURCES holds none of the fitted ids', () => {
    // Given the job ids of room-fit-jobs.json
    const jobIds = new Set(jobs.map((j) => j.id));
    expect(jobIds.size).toBeGreaterThan(0);
    // Then no ART_SOURCES id is among them
    const leftovers = ART_SOURCES.filter((s) => jobIds.has(s.id)).map((s) => s.id);
    expect(leftovers).toEqual([]);
  });
});
