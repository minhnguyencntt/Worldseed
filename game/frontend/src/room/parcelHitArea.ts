import type { BlockedArea, Point } from './types';

/** One place in the village where a snow-job parcel lies. */
export interface ParcelSpot {
  /** Line order: spot 0 is picked up first, after the saved count of picked-up parcels. */
  index: number;
  /** The point on the ground where the parcel lies. The boy walks here to pick it up. */
  at: Point;
  /** The tap area around `at`, in village room units. */
  tap: BlockedArea;
}

/** The parcel spots in the village, one per parcel the snow job allows, on free ground apart from each other. */
export const PARCEL_SPOTS: ParcelSpot[] = [
  { index: 0, at: { x: 130, y: 150 }, tap: { x: 108, y: 128, width: 44, height: 44 } },
  { index: 1, at: { x: 200, y: 140 }, tap: { x: 178, y: 118, width: 44, height: 44 } },
  { index: 2, at: { x: 150, y: 100 }, tap: { x: 128, y: 78, width: 44, height: 44 } },
];

/** The spot whose tap area holds the point, from the spots given; undefined when none does. */
export function parcelAt(point: Point, spots: ParcelSpot[]): ParcelSpot | undefined {
  return spots.find(
    (s) =>
      point.x >= s.tap.x &&
      point.x <= s.tap.x + s.tap.width &&
      point.y >= s.tap.y &&
      point.y <= s.tap.y + s.tap.height,
  );
}

/**
 * The spots still on the ground for a count of picked-up parcels. The save keeps only the count, so
 * the first `picked` spots count as picked up.
 */
export function parcelsLeft(picked: number): ParcelSpot[] {
  return PARCEL_SPOTS.slice(Math.max(0, picked));
}
