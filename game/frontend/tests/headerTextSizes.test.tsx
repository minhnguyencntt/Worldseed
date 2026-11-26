import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HeaderOverlay } from '../src/components/HeaderOverlay';
import { HEADER_TEXT_MIN_PX } from '../src/components/canvasRect';
import { useUiStore } from '../src/store/uiStore';
import { roundFixture } from './fixtures/api';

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
