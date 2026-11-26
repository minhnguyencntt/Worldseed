// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HeaderOverlay, type HeaderOverlayProps } from '../src/components/HeaderOverlay';
import { surfaceColors } from '../src/theme';
import { contrastRatio } from '../src/theme/contrast';
import { roundFixture } from './fixtures/api';

// The store mock is a selector-aware fake: HeaderOverlay calls useUiStore(selector),
// so the fake applies the selector to the state object this suite controls.
const storeState = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));

vi.mock('../src/store/uiStore', () => ({
  useUiStore: (selector: (state: Record<string, unknown>) => unknown) => selector(storeState.current),
}));

// jsdom returns rgb(...) strings for computed colours, so both sides are normalised to rgb().
function toRgb(value: string): string {
  const v = value.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v);
  if (hex) {
    let digits = hex[1];
    if (digits.length === 3) digits = digits.split('').map((c) => c + c).join('');
    const n = parseInt(digits, 16);
    return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
  }
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(v);
  if (rgb) return `rgb(${rgb[1]}, ${rgb[2]}, ${rgb[3]})`;
  throw new Error(`unrecognised colour value: ${value}`);
}

// Colour is inherited in CSS; jsdom does not inherit it, so walk up to the nearest
// element that declares one (empty string means "not set").
function effectiveColour(el: HTMLElement): string {
  for (let node: HTMLElement | null = el; node; node = node.parentElement) {
    const value = getComputedStyle(node).color;
    if (value) return toRgb(value);
  }
  return '';
}

const headerTextToken = surfaceColors.header.text;
const headerAccentToken = surfaceColors.header.textAccent;
const headerSurfaceToken = surfaceColors.header.background;

const props: HeaderOverlayProps = { onSuggest: vi.fn() };

// new URL(rel, import.meta.url) resolves to an http URL under vitest's jsdom env, so resolve from the file path.
const headerPath = resolve(dirname(fileURLToPath(import.meta.url)), '../src/components/HeaderOverlay.tsx');

describe('HeaderOverlay renders theme token colours and no colour literal', () => {
  beforeEach(() => {
    storeState.current = {
      round: roundFixture,
      roundLoading: false,
      roundError: null,
      loadRound: vi.fn(),
      soundEnabled: true,
      toggleSound: vi.fn(),
      toggleSettings: vi.fn(),
    };
  });

  afterEach(() => {
    cleanup();
  });

  it('header text and background use theme tokens', () => {
    // Given the header is rendered with a ready round,
    // when the computed colours of its text elements and its root are read,
    // then each text element has the header text token colour (the suggest button has the accent token),
    // and the header root background has the header surface token colour.
    render(<HeaderOverlay {...props} />);

    const header = document.querySelector<HTMLElement>('[data-testid="header-bar"]');
    expect(header).not.toBeNull();

    const textElements = Array.from(header!.querySelectorAll<HTMLElement>('*')).filter((el) =>
      Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== ''),
    );
    expect(textElements.length).toBeGreaterThan(0);

    for (const el of textElements) {
      const expected = el.closest('button') ? headerAccentToken : headerTextToken;
      expect(effectiveColour(el), `colour of ${el.textContent}`).toBe(toRgb(expected));
    }

    expect(toRgb(getComputedStyle(header!).backgroundColor)).toBe(toRgb(headerSurfaceToken));
  });

  it('header text pair reaches 4.5:1', () => {
    // Given the header text and surface tokens,
    // when their WCAG contrast ratio is computed,
    // then it is at least 4.5:1 for normal text.
    expect(contrastRatio(headerTextToken, headerSurfaceToken)).toBeGreaterThanOrEqual(4.5);
  });

  it('renders error state Retry button with header.text and surface tokens', () => {
    // Given the header is in the round error state with no round loaded,
    // when the Retry button is found and its computed colours are read,
    // then its text colour equals the header.text token,
    // its background equals the header surface token,
    // and the two tokens reach a contrast ratio of at least 4.5:1.
    storeState.current = {
      ...storeState.current,
      round: null,
      roundLoading: false,
      roundError: 'network down',
      loadRound: vi.fn(),
    };
    render(<HeaderOverlay {...props} />);

    const retry = screen.getByRole('button', { name: 'Retry' });
    expect(effectiveColour(retry)).toBe(toRgb(headerTextToken));
    expect(toRgb(getComputedStyle(retry).backgroundColor)).toBe(toRgb(headerSurfaceToken));
    expect(contrastRatio(headerTextToken, headerSurfaceToken)).toBeGreaterThanOrEqual(4.5);
  });

  it('loading round pill uses header.text and surface tokens', () => {
    // Given the header is rendered while a round is loading,
    // when the loading round pill is found and its computed colours are read,
    // then its text colour equals the header.text token,
    // its background equals the header surface token,
    // and the two tokens reach a contrast ratio of at least 4.5:1.
    storeState.current = {
      ...storeState.current,
      round: roundFixture,
      roundLoading: true,
      roundError: null,
    };
    render(<HeaderOverlay {...props} />);

    const pill = document.querySelector<HTMLElement>('[data-testid="round-pill"][data-state="loading"]');
    expect(pill).not.toBeNull();
    expect(effectiveColour(pill!)).toBe(toRgb(headerTextToken));
    expect(toRgb(getComputedStyle(pill!).backgroundColor)).toBe(toRgb(headerSurfaceToken));
    expect(contrastRatio(headerTextToken, headerSurfaceToken)).toBeGreaterThanOrEqual(4.5);
  });

  it("empty state 'No active round' uses header.text and surface tokens", () => {
    // Given the header is rendered with no round, no loading and no error,
    // when the 'No active round' text is found and its computed colours are read,
    // then its text colour equals the header.text token,
    // its background equals the header surface token,
    // and the two tokens reach a contrast ratio of at least 4.5:1.
    storeState.current = {
      ...storeState.current,
      round: null,
      roundLoading: false,
      roundError: null,
    };
    render(<HeaderOverlay {...props} />);

    const empty = screen.getByText('No active round');
    expect(effectiveColour(empty)).toBe(toRgb(headerTextToken));
    expect(toRgb(getComputedStyle(empty).backgroundColor)).toBe(toRgb(headerSurfaceToken));
    expect(contrastRatio(headerTextToken, headerSurfaceToken)).toBeGreaterThanOrEqual(4.5);
  });

  it('error state text other than Retry uses header.text and surface tokens', () => {
    // Given the header is in the round error state,
    // when every text element of the round pill except the Retry button is read,
    // then each has the header.text token colour,
    // each background equals the header surface token,
    // and the two tokens reach a contrast ratio of at least 4.5:1.
    storeState.current = {
      ...storeState.current,
      round: null,
      roundLoading: false,
      roundError: 'network down',
    };
    render(<HeaderOverlay {...props} />);

    const pill = document.querySelector<HTMLElement>('[data-testid="round-pill"][data-state="error"]');
    expect(pill).not.toBeNull();
    const textElements = [pill!, ...Array.from(pill!.querySelectorAll<HTMLElement>('*'))].filter((el) =>
      Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== ''),
    );
    expect(textElements.length).toBeGreaterThan(0);

    for (const el of textElements) {
      expect(el.closest('button'), `${el.textContent} is not inside the Retry button`).toBeNull();
      expect(effectiveColour(el), `colour of ${el.textContent}`).toBe(toRgb(headerTextToken));
      expect(toRgb(getComputedStyle(el).backgroundColor), `background of ${el.textContent}`).toBe(
        toRgb(headerSurfaceToken),
      );
    }
    expect(contrastRatio(headerTextToken, headerSurfaceToken)).toBeGreaterThanOrEqual(4.5);
  });

  it('no colour literal in HeaderOverlay source', () => {
    // Given the HeaderOverlay source file,
    // when its text is searched for colour literals (hex, rgb(, rgba(, hsl(, hsla()
    // and Tailwind colour utility classes),
    // then no match is found.
    const src = readFileSync(headerPath, 'utf8');
    expect(src).not.toMatch(
      /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(|\b(?:text|bg|border|from|to)-(?:white|black|gray|slate|zinc|red|blue|green|yellow|amber|orange|pink|purple|indigo|sky|teal|cyan|lime|emerald|rose|violet|neutral|stone)\b/,
    );
  });
});
