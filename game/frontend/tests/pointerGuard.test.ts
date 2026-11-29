import { beforeEach, describe, expect, it } from 'vitest';
import { collectUiRects, isOverUi, isTap, TAP_THRESHOLD_PX } from '../src/phaser/pointerGuard';

// A DOMRect-shaped object for stubbing getBoundingClientRect in jsdom.
function rectOf(left: number, top: number, width: number, height: number): DOMRect {
  return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) } as DOMRect;
}

// Appends an element with a fixed client rect to the document body and returns it.
function addStubbed(tag: string, rect: DOMRect, attrs: Record<string, string> = {}): HTMLElement {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  el.getBoundingClientRect = () => rect;
  document.body.appendChild(el);
  return el;
}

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

describe('collectUiRects ignores overlay root', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('collectUiRects ignores overlay root: only the four marked UI rects are returned, and the transparent full-canvas root is not', () => {
    // Given a 1120x630 canvas, a full-canvas transparent root without the data-ui-block mark,
    // and header, story panel, tabs and action menu elements marked data-ui-block
    addStubbed('canvas', rectOf(0, 0, 1120, 630));
    addStubbed('div', rectOf(0, 0, 1120, 630));
    addStubbed('header', rectOf(0, 0, 1120, 40), { 'data-ui-block': '' });
    addStubbed('section', rectOf(0, 470, 1120, 80), { 'data-ui-block': '' });
    addStubbed('nav', rectOf(0, 430, 1120, 30), { 'data-ui-block': '' });
    addStubbed('menu', rectOf(900, 200, 200, 120), { 'data-ui-block': '' });

    // When the UI rects are collected from the document
    const rects = collectUiRects(document);

    // Then exactly four rects are returned, and a point inside the header is over UI while open floor is not
    expect(rects).toHaveLength(4);
    expect(isOverUi(500, 20, rects)).toBe(true);
    expect(isOverUi(500, 300, rects)).toBe(false);
  });

  it('collectUiRects ignores overlay root: a marked root covering the whole canvas is excluded too', () => {
    // Given a 1120x630 canvas and a transparent root marked data-ui-block that covers the whole canvas
    addStubbed('canvas', rectOf(0, 0, 1120, 630));
    addStubbed('div', rectOf(0, 0, 1120, 630), { 'data-ui-block': '' });
    addStubbed('header', rectOf(0, 0, 1120, 40), { 'data-ui-block': '' });

    // When the UI rects are collected from the document
    const rects = collectUiRects(document);

    // Then only the header rect is returned, so open floor is not over UI
    expect(rects.map((r) => [r.left, r.top, r.width, r.height])).toEqual([[0, 0, 1120, 40]]);
    expect(isOverUi(500, 300, rects)).toBe(false);
  });
});
