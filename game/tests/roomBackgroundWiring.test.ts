import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadWorld } from '../src/content/loader';
import { parseManifest } from '../src/assets/manifest';
import { decodePng } from '../frontend/src/lib/pngDecode';
import { FLOOR_TOP_Y, FLOOR_BOTTOM_Y } from '../frontend/src/layout/roomLayout';

const WORLD_DIR = resolve(__dirname, '../src/content/worlds/the-boys-room');
const MANIFEST_FILE = resolve(__dirname, '../public/assets/worlds/the-boys-room/manifest.json');
const OLD_IDS = ['room/wall', 'room/wainscot', 'room/floor'];

function loadManifest() {
  const result = parseManifest(JSON.parse(readFileSync(MANIFEST_FILE, 'utf8')));
  if (!result.ok) throw new Error('manifest invalid');
  return result.data;
}

describe('bedroom room/background wiring', () => {
  it('scene uses room/background only', () => {
    // Given the bedroom scene and the manifest
    const world = loadWorld(WORLD_DIR);
    const bedroom = world.scenes.find((s) => s.id === 'bedroom')!;
    const objects = bedroom.objects;

    // Then exactly one room/background object sits at 0,0 and no old room asset is used
    const bg = objects.filter((o) => o.asset === 'room/background');
    expect(bg).toHaveLength(1);
    expect(bg[0].position).toEqual({ x: 0, y: 0 });
    expect(objects.filter((o) => OLD_IDS.includes(o.asset as string))).toHaveLength(0);

    // And the manifest lists room/background 480x270 and no stale ids
    const assets = loadManifest().assets;
    const ids = assets.map((a) => a.id);
    expect(assets.find((a) => a.id === 'room/background')?.dimensions).toEqual({ width: 480, height: 270 });
    for (const stale of [...OLD_IDS, 'room/rug']) expect(ids).not.toContain(stale);
  });

  it('floor band matches background art', () => {
    // Given the background art at the manifest path
    const entry = loadManifest().assets.find((a) => a.id === 'room/background')!;
    const file = resolve(__dirname, '../public/assets', entry.path);
    const png = decodePng(new Uint8Array(readFileSync(file)));
    const px = (x: number, y: number) => Array.from(png.data.slice((y * png.width + x) * 4, (y * png.width + x) * 4 + 4));

    // Then the pixel just below the floor top differs from just above, and the image reaches the floor bottom
    expect(px(240, FLOOR_TOP_Y + 2)).not.toEqual(px(240, FLOOR_TOP_Y - 2));
    expect(png.height).toBeGreaterThanOrEqual(FLOOR_BOTTOM_Y);
  });
});
