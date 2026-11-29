// UNIT-1065 (REQ-518): ART_SOURCES keeps no old code-drawn room, furniture, light-shape or hover-frame source.
import { describe, it, expect } from 'vitest';
import { ART_SOURCES } from './sources';

// Manifest ids of the deleted roomBackground, roomFurniture, lightEffects and hoverFrame sources.
const OLD_IDS = [
  'room/wall',
  'room/wainscot',
  'room/floor',
  'room/rug',
  'room/desk',
  'room/computer',
  'room/lamp',
  'room/plant',
  'room/poster',
  'room/bookshelf',
  'room/bed',
  'room/door',
  'room/window',
  'scene:effect-glow',
  'scene:effect-shaft',
  'scene:effect-door-light',
  'scene:effect-ambient-tint',
  'scene:effect-vignette',
  'ui/hover-frame',
];

describe('ART_SOURCES', () => {
  it('ART_SOURCES has no old room, furniture, light-shape or hover-frame source', () => {
    // Given the art sources the generator reads,
    // When their ids are compared with the old code-drawn ids,
    // Then none matches.
    const ids = ART_SOURCES.map((s) => s.id);
    expect(ids.filter((id) => OLD_IDS.includes(id))).toEqual([]);
    expect(ids.filter((id) => id.startsWith('room/') && id !== 'room/background')).toEqual([]);
    expect(ids.filter((id) => id.startsWith('scene:effect-'))).toEqual([]);
  });
});
