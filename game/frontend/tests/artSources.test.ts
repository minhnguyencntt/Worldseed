import { describe, it, expect } from 'vitest';
import { ART_SOURCES } from '../src/art/sources';
import { generateAssets } from '../src/lib/generateAssets';
import { PALETTE } from '../src/lib/palette';
import { readPngSize } from '../src/lib/pngEncode';

const HOVER_FRAME_ID = 'ui/hover-frame';
const HOVER_FRAME_PATH = 'ui/frames/hover-frame.png';

describe('ART_SOURCES hover frame registration (REQ-297 / UNIT-611)', () => {
  it('registers ui/hover-frame exactly once in ART_SOURCES', () => {
    // Given ART_SOURCES, when searched by id, then exactly one entry has id ui/hover-frame
    expect(ART_SOURCES.filter((s) => s.id === HOVER_FRAME_ID)).toHaveLength(1);
  });

  it('hover frame manifest entry has dimensions 16x16, a 16x16 PNG, and deterministic bytes', () => {
    // Given generateAssets(ART_SOURCES, PALETTE), when the result is read
    const first = generateAssets(ART_SOURCES, PALETTE);
    const second = generateAssets(ART_SOURCES, PALETTE);

    // then entries holds ui/hover-frame with dimensions 16x16
    const entry = first.entries.find((e) => e.id === HOVER_FRAME_ID);
    expect(entry, 'manifest entry for ui/hover-frame').toBeDefined();
    expect(entry?.path).toBe(HOVER_FRAME_PATH);
    expect(entry?.dimensions).toEqual({ width: 16, height: 16 });

    // and files holds its PNG, whose readPngSize is 16x16
    const file = first.files.find((f) => f.path === HOVER_FRAME_PATH);
    expect(file, 'generated PNG for ui/hover-frame').toBeDefined();
    expect(readPngSize(file!.bytes)).toEqual({ width: 16, height: 16 });

    // Given generateAssets is run twice, then the PNG bytes for ui/hover-frame are identical
    const again = second.files.find((f) => f.path === HOVER_FRAME_PATH);
    expect(again, 'second run PNG for ui/hover-frame').toBeDefined();
    expect(Buffer.from(again!.bytes).equals(Buffer.from(file!.bytes))).toBe(true);
  });
});
