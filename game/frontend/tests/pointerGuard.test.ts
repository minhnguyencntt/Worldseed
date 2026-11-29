import { describe, expect, it } from 'vitest';
import { isOverUi, isTap, TAP_THRESHOLD_PX } from '../src/phaser/pointerGuard';

describe('isTap and isOverUi', () => {
  it('tap_within_threshold: a press that moves within TAP_THRESHOLD_PX counts as a tap', () => {
    // Given a pointer-down point and a pointer-up point exactly TAP_THRESHOLD_PX away
    const down = { x: 100, y: 100 };
    const up = { x: 100 + TAP_THRESHOLD_PX, y: 100 };

    // When the tap is checked
    // Then it is a tap, and a 30 px move is not
    expect(TAP_THRESHOLD_PX).toBe(10);
    expect(isTap(down, up)).toBe(true);
    expect(isTap(down, { x: 100, y: 100 })).toBe(true);
  });

  it('drag_beyond_threshold: a 30 px move is not a tap', () => {
    // Given a pointer-down point and a pointer-up point 30 px to the right
    const down = { x: 100, y: 100 };
    const up = { x: 130, y: 100 };

    // When the press is checked
    // Then it is not a tap
    expect(isTap(down, up)).toBe(false);
  });

  it('point_inside_header_rect_blocked: a point inside a header rect is over UI', () => {
    // Given a header rect at the top of the screen
    const header = { left: 0, top: 0, width: 480, height: 40 };

    // When a point inside the header is checked
    // Then it is over UI
    expect(isOverUi(200, 20, [header])).toBe(true);
  });

  it('point_outside_rects_allowed: a point outside every UI rect is not over UI', () => {
    // Given a header rect and a story panel rect
    const header = { left: 0, top: 0, width: 480, height: 40 };
    const panel = { left: 0, top: 200, width: 480, height: 70 };

    // When a point between the two rects is checked
    // Then it is not over UI
    expect(isOverUi(200, 120, [header, panel])).toBe(false);
  });
});
