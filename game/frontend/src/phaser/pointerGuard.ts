import type { ScreenRect } from './pointerMapping';

// A press counts as a tap only when the pointer moved no more than this many client pixels.
export const TAP_THRESHOLD_PX = 10;

// True when the pointer-up point is within TAP_THRESHOLD_PX of the pointer-down point.
export function isTap(down: { x: number; y: number }, up: { x: number; y: number }): boolean {
  return Math.hypot(up.x - down.x, up.y - down.y) <= TAP_THRESHOLD_PX;
}

// True when the point lies inside any of the given rects (edges included).
export function isOverUi(x: number, y: number, rects: ScreenRect[]): boolean {
  return rects.some((r) => x >= r.left && x <= r.left + r.width && y >= r.top && y <= r.top + r.height);
}

// Client rects of every element marked data-ui-block.
export function collectUiRects(doc: Document): ScreenRect[] {
  return Array.from(doc.querySelectorAll<HTMLElement>('[data-ui-block]'), (el) => el.getBoundingClientRect());
}
