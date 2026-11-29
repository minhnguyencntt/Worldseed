import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Header } from '../src/components/Header';
import { HEADER_CONTROL_MIN_PX, HEADER_EDGE_PX, HEADER_TEXT_MIN_PX, PANE_GAP } from '../src/components/canvasRect';
import { useUiStore } from '../src/store/uiStore';
import { roundFixture } from './fixtures/api';

// All network calls are mocked: the round store's loader must never reach a real server.
vi.mock('../src/api/client');

// jsdom has no layout engine, so bounding boxes are derived from the rendered inline styles:
// explicit width/minWidth/maxWidth win, text is estimated at 0.6 em per character plus padding,
// and the header is a single nowrap flex row where only items without `shrink-0` may shrink.
const PADDING_X = 24;
type Box = { el: HTMLElement; width: number; shrinkable: boolean };

const px = (v: string): number | undefined => (v.endsWith('px') ? parseFloat(v) : undefined);

function naturalWidth(el: HTMLElement): number {
  const st = el.style;
  const explicit = px(st.width);
  const children = Array.from(el.children).filter((c) => !c.className.toString().includes('absolute')) as HTMLElement[];
  let w: number;
  if (explicit !== undefined) {
    w = explicit;
  } else if (el.tagName !== 'BUTTON' && children.length > 0) {
    const widths = children.map(naturalWidth);
    w = el.className.toString().includes('flex-col')
      ? Math.max(...widths)
      : widths.reduce((a, b) => a + b, 0) + PANE_GAP * (widths.length - 1);
  } else {
    const size = px(st.fontSize) ?? HEADER_TEXT_MIN_PX;
    const text = (el.textContent ?? '').trim();
    w = text ? text.length * size * 0.6 + PADDING_X : 0;
  }
  w = Math.max(w, px(st.minWidth) ?? 0);
  const max = px(st.maxWidth);
  return max !== undefined ? Math.min(w, max) : w;
}

function layoutHeader(header: HTMLElement, viewport: number) {
  const items: Box[] = [];
  for (const child of Array.from(header.children) as HTMLElement[]) {
    if (child.getAttribute('role') === 'dialog' || child.className.toString().includes('absolute')) continue;
    const w = naturalWidth(child);
    if (w > 0) items.push({ el: child, width: w, shrinkable: !child.className.toString().includes('shrink-0') });
  }
  const avail = viewport - 2 * HEADER_EDGE_PX - PANE_GAP * (items.length - 1);
  let overflow = items.reduce((a, b) => a + b.width, 0) - avail;
  for (const item of items) {
    if (overflow <= 0) break;
    if (!item.shrinkable) continue;
    const cut = Math.min(item.width, overflow);
    item.width -= cut;
    overflow -= cut;
  }
  let x = HEADER_EDGE_PX;
  return items.map((item) => {
    const box = { el: item.el, left: x, right: x + item.width, width: item.width };
    x += item.width + PANE_GAP;
    return box;
  });
}

function setViewport(width: number, height: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: width });
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: height });
}

describe('Header layout', () => {
  beforeEach(() => {
    useUiStore.setState(useUiStore.getInitialState(), true);
    useUiStore.setState({ roundLoading: false, round: roundFixture, roundError: undefined });
  });
  afterEach(() => {
    cleanup();
  });

  it('header controls stay inside the viewport at 375x812', () => {
    // Given a 375x812 viewport
    setViewport(375, 812);
    // When the header renders
    render(<Header />);
    const header = screen.getByTestId('header-bar');
    const boxes = layoutHeader(header, 375);
    // Then every direct control's right edge is inside the viewport and nothing overflows sideways
    expect(boxes.length).toBeGreaterThan(0);
    for (const box of boxes) {
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(375);
    }
    // And the world title, Suggest and the overflow menu button (44x44) are present
    expect(screen.getByTestId('header-world-name')).toBeTruthy();
    expect(screen.getByRole('button', { name: /suggest/i })).toBeTruthy();
    const menu = screen.getByRole('button', { name: 'Menu' }) as HTMLElement;
    expect(parseFloat(menu.style.width)).toBeGreaterThanOrEqual(HEADER_CONTROL_MIN_PX);
    expect(parseFloat(menu.style.height)).toBeGreaterThanOrEqual(HEADER_CONTROL_MIN_PX);
    // And neighbours are at least 8 px apart
    for (let i = 1; i < boxes.length; i++) expect(boxes[i].left - boxes[i - 1].right).toBeGreaterThanOrEqual(8);
  });

  it('header controls stay inside the viewport at 1440x900', () => {
    // Given a 1440x900 viewport
    setViewport(1440, 900);
    // When the header renders
    render(<Header />);
    const header = screen.getByTestId('header-bar');
    const boxes = layoutHeader(header, 1440);
    // Then every control's right edge is inside the viewport
    expect(boxes.length).toBeGreaterThan(0);
    for (const box of boxes) {
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(1440);
    }
    // And the world title, Suggest, sound, settings and Start over are all reachable
    expect(screen.getByTestId('header-world-name')).toBeTruthy();
    expect(screen.getByRole('button', { name: /suggest/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Toggle sound' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Settings' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /start over/i })).toBeTruthy();
  });
});
