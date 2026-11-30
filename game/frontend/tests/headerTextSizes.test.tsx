import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HeaderOverlay } from '../src/components/HeaderOverlay';
import { HEADER_TEXT_MIN_PX } from '../src/components/headerMetrics';
import { useUiStore } from '../src/store/uiStore';
import { roundFixture } from './fixtures/api';
import { fontGrid, fontSizes } from '../src/theme/fonts';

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
      expect(size % fontGrid.display).toBe(0);
    }
    expect(Number.isFinite(HEADER_TEXT_MIN_PX)).toBe(true);
    expect(HEADER_TEXT_MIN_PX % fontGrid.display).toBe(0);
  });
});
