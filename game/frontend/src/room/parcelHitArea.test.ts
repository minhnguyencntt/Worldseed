import { describe, expect, it } from 'vitest';
import type { BlockedArea, Point } from './types';
import { parcelAt, parcelsLeft, PARCEL_SPOTS } from './parcelHitArea';
import { villageRoom, villageStalls } from './rooms/villageRoom';
import { PARCEL_LIMIT } from './snowJob';

// Contract (parcel spots in the village):
//  - There is one spot per parcel the snow job allows, numbered 0.. in line order.
//  - Each spot has a point where its parcel lies (`at`) and a tap area around it that is at least
//    44x44 in village room units and holds `at`.
//  - Tap areas do not overlap each other, the village's blocked areas, the stall tap areas or the
//    winter gate. Each parcel lies on free ground the boy can walk to.
//  - parcelAt returns the spot whose tap area holds a point, else undefined.
//  - parcelsLeft(picked) returns the spots still on the ground for a saved count of picked-up
//    parcels. The save keeps only a count, so the first `picked` spots count as picked up.
//    Known gap: a parcel picked up in one session that is not first in line can show again after a
//    reload, because the save keeps no parcel identities. Closing it needs the save to record them.

const VILLAGE = { width: villageRoom.width, height: villageRoom.height };
/** The drawn winter gate's tap zone in the village (see VillageScene). */
const GATE_TAP: BlockedArea = { x: 264, y: 110, width: 36, height: 40 };
const MIN_TAP = 44;

function overlaps(a: BlockedArea, b: BlockedArea): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

function holds(area: BlockedArea, p: Point): boolean {
  return p.x >= area.x && p.x <= area.x + area.width && p.y >= area.y && p.y <= area.y + area.height;
}

describe('parcel spots', () => {
  it('has one spot for each parcel the snow job allows, in line order', () => {
    expect(PARCEL_SPOTS).toHaveLength(PARCEL_LIMIT);
    expect(PARCEL_SPOTS.map((s) => s.index)).toEqual([0, 1, 2]);
  });

  it('gives every spot a tap area of at least 44x44 inside the village', () => {
    for (const spot of PARCEL_SPOTS) {
      expect(spot.tap.width, `spot ${spot.index} width`).toBeGreaterThanOrEqual(MIN_TAP);
      expect(spot.tap.height, `spot ${spot.index} height`).toBeGreaterThanOrEqual(MIN_TAP);
      expect(spot.tap.x).toBeGreaterThanOrEqual(0);
      expect(spot.tap.y).toBeGreaterThanOrEqual(0);
      expect(spot.tap.x + spot.tap.width).toBeLessThanOrEqual(VILLAGE.width);
      expect(spot.tap.y + spot.tap.height).toBeLessThanOrEqual(VILLAGE.height);
    }
  });

  it('holds each parcel point inside its own tap area', () => {
    for (const spot of PARCEL_SPOTS) {
      expect(holds(spot.tap, spot.at), `spot ${spot.index}`).toBe(true);
    }
  });

  it('keeps the tap areas apart from one another', () => {
    for (let i = 0; i < PARCEL_SPOTS.length; i++) {
      for (let j = i + 1; j < PARCEL_SPOTS.length; j++) {
        expect(overlaps(PARCEL_SPOTS[i].tap, PARCEL_SPOTS[j].tap), `spots ${i} and ${j}`).toBe(false);
      }
    }
  });

  it('keeps the tap areas off the village blocked areas, the stalls and the winter gate', () => {
    for (const spot of PARCEL_SPOTS) {
      for (const block of villageRoom.blocked) {
        expect(overlaps(spot.tap, block), `spot ${spot.index} against a blocked area`).toBe(false);
      }
      for (const stall of villageStalls) {
        expect(overlaps(spot.tap, stall.tap), `spot ${spot.index} against the ${stall.shopId} stall`).toBe(false);
      }
      expect(overlaps(spot.tap, GATE_TAP), `spot ${spot.index} against the winter gate`).toBe(false);
    }
  });

  it('puts each parcel on free ground, not inside a blocked area', () => {
    for (const spot of PARCEL_SPOTS) {
      const inside = villageRoom.blocked.some((r) => holds(r, spot.at));
      expect(inside, `spot ${spot.index}`).toBe(false);
    }
  });
});

describe('parcelAt', () => {
  it('returns the spot whose tap area holds the point', () => {
    for (const spot of PARCEL_SPOTS) {
      expect(parcelAt(spot.at, PARCEL_SPOTS)).toBe(spot);
    }
  });

  it('returns undefined for a point on the ground away from every parcel', () => {
    expect(parcelAt({ x: 290, y: 170 }, PARCEL_SPOTS)).toBeUndefined();
  });

  it('returns undefined when the point is only over a spot that is not in the list given', () => {
    expect(parcelAt(PARCEL_SPOTS[0].at, [PARCEL_SPOTS[1]])).toBeUndefined();
  });
});

describe('parcelsLeft', () => {
  it('shows every parcel on a fresh game', () => {
    expect(parcelsLeft(0)).toEqual(PARCEL_SPOTS);
  });

  it('shows the parcels after the picked-up ones, in line order', () => {
    expect(parcelsLeft(1).map((s) => s.index)).toEqual([1, 2]);
    expect(parcelsLeft(2).map((s) => s.index)).toEqual([2]);
  });

  it('shows no parcels once the snow job limit is reached', () => {
    expect(parcelsLeft(PARCEL_LIMIT)).toEqual([]);
  });

  it('shows no parcels for a count above the limit', () => {
    expect(parcelsLeft(PARCEL_LIMIT + 2)).toEqual([]);
  });
});
