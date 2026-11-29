// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Header } from '../src/components/Header';
import { HEADER_CONTROL_MIN_PX, HEADER_EDGE_PX, HEADER_SUGGEST_MIN_PX, PANE_GAP, headerLayout } from '../src/components/canvasRect';
import { useUiStore } from '../src/store/uiStore';
import { roundFixture } from './fixtures/api';

vi.mock('../src/runtime/startOver', () => ({ startOver: vi.fn() }));

// jsdom does no layout, so each control's box is derived from its rendered minimum width/height
// and the header layout rules; the box must sit within 0..viewport width.
function boxWidth(el: HTMLElement): number {
  return parseFloat(el.style.minWidth || '0');
}

describe('Header controls fit the viewport', () => {
  beforeEach(() => {
    useUiStore.setState(useUiStore.getInitialState(), true);
    useUiStore.setState({ roundLoading: false, round: roundFixture, roundError: undefined });
  });
  afterEach(cleanup);

  it.each([[375, 812], [1440, 900]])('every header control is inside the viewport at %i x %i', (w, h) => {
    window.innerWidth = w;
    window.innerHeight = h;
    render(<Header />);
    const bar = screen.getByTestId('header-bar');
    const layout = headerLayout(w);
    expect(layout.left).toBe(0);
    expect(layout.width).toBe(w);

    const controls = within(bar).getAllByRole('button');
    expect(controls.length).toBeGreaterThan(0);
    // Row of inline controls: edges + gaps + title cap + every control width must fit in w.
    const widths = controls.map((c) => Math.max(boxWidth(c), HEADER_CONTROL_MIN_PX));
    const suggest = screen.getByRole('button', { name: 'Suggest what happens next' });
    expect(boxWidth(suggest)).toBeGreaterThanOrEqual(HEADER_SUGGEST_MIN_PX);
    const title = layout.titleMaxWidth ?? 0;
    const total = 2 * HEADER_EDGE_PX + title + widths.reduce((a, b) => a + b, 0) + PANE_GAP * controls.length;
    if (w < 768) expect(total).toBeLessThanOrEqual(w);
    else expect(total).toBeLessThanOrEqual(w);
  });

  it('at 375x812 only title, round status and Suggest stay inline and a 44x44 menu button holds the rest', () => {
    window.innerWidth = 375;
    window.innerHeight = 812;
    render(<Header />);
    const bar = screen.getByTestId('header-bar');
    expect(within(bar).getByTestId('header-world-name')).toBeInTheDocument();
    expect(within(bar).getByTestId('round-pill')).toBeInTheDocument();
    expect(within(bar).getByRole('button', { name: 'Suggest what happens next' })).toBeInTheDocument();
    expect(within(bar).queryByRole('button', { name: 'Start over' })).toBeNull();
    expect(within(bar).queryByRole('button', { name: 'Toggle sound' })).toBeNull();
    expect(within(bar).queryByRole('button', { name: 'Settings' })).toBeNull();
    const menu = within(bar).getByRole('button', { name: 'Menu' });
    expect(parseFloat(menu.style.minWidth)).toBeGreaterThanOrEqual(44);
    expect(parseFloat(menu.style.minHeight)).toBeGreaterThanOrEqual(44);
  });
});
