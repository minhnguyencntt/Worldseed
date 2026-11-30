import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HeaderOverlay } from '../src/components/HeaderOverlay';
import { HeaderMenu } from '../src/components/HeaderMenu';
import { HEADER_CONTROL_MIN_PX, HEADER_TEXT_MIN_PX } from '../src/components/headerMetrics';
import { useUiStore } from '../src/store/uiStore';
import { roundFixture } from './fixtures/api';
import { BODY_FONT_FAMILY, DISPLAY_FONT_FAMILY, fontGrid, fontSizes } from '../src/theme/fonts';

// All network calls are mocked: the round store's loader must never reach a real server.
vi.mock('../src/api/client');

function textElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('*')).filter((el) =>
    Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent!.trim() !== ''),
  );
}

describe('HeaderOverlay text sizes', () => {
  beforeEach(() => {
    useUiStore.setState(useUiStore.getInitialState(), true);
  });

  afterEach(() => {
    cleanup();
  });

  it('loading: every header text element has fontSize of at least HEADER_TEXT_MIN_PX', () => {
    // Given the round is still loading
    useUiStore.setState({ roundLoading: true, round: undefined, roundError: undefined });
    const { container } = render(<HeaderOverlay />);

    // When the header is rendered, then every text element is at least the minimum size
    const els = textElements(container);
    expect(els.length).toBeGreaterThan(0);
    for (const el of els) expect(parseFloat(el.style.fontSize)).toBeGreaterThanOrEqual(HEADER_TEXT_MIN_PX);
  });

  it('empty: every header text element has fontSize of at least HEADER_TEXT_MIN_PX', () => {
    // Given no round and no loading or error state
    useUiStore.setState({ roundLoading: false, round: undefined, roundError: undefined });
    const { container } = render(<HeaderOverlay />);

    // When the header is rendered, then every text element is at least the minimum size
    const els = textElements(container);
    expect(els.length).toBeGreaterThan(0);
    for (const el of els) expect(parseFloat(el.style.fontSize)).toBeGreaterThanOrEqual(HEADER_TEXT_MIN_PX);
  });

  it('error: every header text element has fontSize of at least HEADER_TEXT_MIN_PX', () => {
    // Given the round request failed
    useUiStore.setState({ roundLoading: false, round: undefined, roundError: 'Round service returned 500' });
    const { container } = render(<HeaderOverlay />);

    // When the header is rendered, then every text element is at least the minimum size
    const els = textElements(container);
    expect(els.length).toBeGreaterThan(0);
    for (const el of els) expect(parseFloat(el.style.fontSize)).toBeGreaterThanOrEqual(HEADER_TEXT_MIN_PX);
  });

  it('loaded: every header text element has fontSize of at least HEADER_TEXT_MIN_PX', () => {
    // Given a loaded round
    useUiStore.setState({ roundLoading: false, round: roundFixture, roundError: undefined });
    const { container } = render(<HeaderOverlay />);

    // When the header is rendered, then every text element is at least the minimum size
    const els = textElements(container);
    expect(els.length).toBeGreaterThan(0);
    for (const el of els) expect(parseFloat(el.style.fontSize)).toBeGreaterThanOrEqual(HEADER_TEXT_MIN_PX);
  });
});

describe('header text size sources', () => {
  it('header text sizes are finite multiples of the font grid', () => {
    for (const size of [HEADER_TEXT_MIN_PX]) {
      expect(Number.isFinite(size)).toBe(true);
      expect(size % fontGrid.display).toBe(0);
    }
    for (const size of Object.values(fontSizes.body)) {
      expect(Number.isFinite(size)).toBe(true);
      expect(size % fontGrid.body).toBe(0);
    }
  });
});

describe('HeaderOverlay rendered sizes sit on the font grid', () => {
  afterEach(() => {
    cleanup();
  });

  it('header sizes finite grid multiples', () => {
    // Given a loaded round
    useUiStore.setState(useUiStore.getInitialState(), true);
    useUiStore.setState({ roundLoading: false, round: roundFixture, roundError: undefined });
    const { container } = render(<HeaderOverlay />);

    // When the header is rendered, then each text size is finite, >= min and a multiple of fontGrid
    const els = textElements(container);
    expect(els.length).toBeGreaterThan(0);
    for (const el of els) {
      const size = parseFloat(el.style.fontSize);
      expect(Number.isFinite(size)).toBe(true);
      expect(size).toBeGreaterThanOrEqual(HEADER_TEXT_MIN_PX);
      if (el.style.fontFamily.includes('Press Start')) expect(size % fontGrid.display).toBe(0);
    }
    expect(Number.isFinite(HEADER_TEXT_MIN_PX)).toBe(true);
    expect(HEADER_TEXT_MIN_PX % fontGrid.display).toBe(0);
  });
});

describe('HeaderMenu trigger style', () => {
  afterEach(() => {
    cleanup();
  });

  it.each([[375, 812], [1440, 900]])('Menu label is 16 px or more at %i x %i', (w, h) => {
    // Given a viewport of w x h
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: h });

    // When the Menu is rendered
    render(<HeaderMenu items={[{ label: 'Start over', onSelect: () => {} }]} />);
    const trigger = screen.getByRole('button', { name: 'Menu' });

    // Then the trigger is at least 16 px, at least 44 px, padded 12 px, never wraps, and has no fixed size
    expect(parseFloat(trigger.style.fontSize)).toBeGreaterThanOrEqual(HEADER_TEXT_MIN_PX);
    expect(trigger.style.minWidth).toBe(`${HEADER_CONTROL_MIN_PX}px`);
    expect(trigger.style.minHeight).toBe(`${HEADER_CONTROL_MIN_PX}px`);
    expect(trigger.style.paddingInline || trigger.style.paddingLeft).toBe('12px');
    expect(trigger.style.whiteSpace).toBe('nowrap');
    expect(trigger.style.width).toBe('');
    expect(trigger.style.height).toBe('');
  });
});

describe('HeaderOverlay fonts at 1440x900', () => {
  afterEach(cleanup);

  it('uses body font for labels and status and pixel font only for the title at most 20px at 1440x900', () => {
    // Given an open round at 1440x900, then status and buttons use the body font and only the title uses the pixel font.
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1440 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 900 });
    useUiStore.setState(useUiStore.getInitialState(), true);
    useUiStore.setState({ roundLoading: false, round: roundFixture, roundError: undefined });
    render(<HeaderOverlay />);
    const norm = (v: string) => v.replace(/["']/g, '').replace(/\s+/g, ' ').trim();
    const status = screen.getByTestId('header-status');
    expect(norm(getComputedStyle(status).fontFamily)).toBe(norm(BODY_FONT_FAMILY));
    for (const name of ['Suggest what happens next', 'Menu']) {
      expect(norm(getComputedStyle(screen.getByRole('button', { name })).fontFamily)).toBe(norm(BODY_FONT_FAMILY));
    }
    const title = screen.getByTestId('header-title');
    expect(norm(getComputedStyle(title).fontFamily)).toBe(norm(DISPLAY_FONT_FAMILY));
    const size = parseFloat(title.style.fontSize);
    expect(size).toBeLessThanOrEqual(20);
    expect(size % fontGrid.display).toBe(0);
  });
});
