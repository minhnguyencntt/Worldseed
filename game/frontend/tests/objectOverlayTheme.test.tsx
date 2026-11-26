// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ObjectOverlay } from '../src/components/ObjectOverlay';
import { type CanvasLayout } from '../src/lib/anchor';
import { useGameStore } from '../src/store/gameStore';
import { useUiStore } from '../src/store/uiStore';
import { surfaceColors, themePairs } from '../src/theme';
import { contrastRatio } from '../src/theme/contrast';

// REQ-SG15-2: ObjectOverlay reads every text and background colour from the theme tokens.
// The focused object is `desk` from the bundled bedroom scene (name "Desk", one action "Inspect"),
// which is the same shape as the ObjectDef in game/src. The overlay reads name and actions from the
// scene, so the desk fixture is the real bundled definition rather than a copy.
const DESK_ID = 'desk';
const DESK_NAME = 'Desk';
const DESK_ACTION_LABEL = 'Inspect';
const START_LAYOUT: CanvasLayout = { left: 0, top: 0, zoom: 1, dpr: 1 };

// The CSS variable the overlay uses for each role, mapped to the objectOverlay token it stands for.
// The surface variable stands for the overlay background token. Any variable not listed here
// (for example the removed --theme-accent) has no token, so it must fail the test.
const ROLE_TO_TOKEN: Record<string, 'text' | 'textAccent' | 'background' | undefined> = {
  'object-overlay-text': 'text',
  'object-overlay-text-accent': 'textAccent',
  'object-overlay-surface': 'background',
};

// Resolves a var(--theme-<role>) reference to its objectOverlay token name and hex value.
function resolveThemeVar(cssVar: string): { token: string; hex: string } {
  const match = /^var\(--theme-([A-Za-z-]+)\)$/.exec(cssVar);
  expect(match, `not a theme variable reference: ${cssVar}`).not.toBeNull();
  const role = match![1];
  const token = ROLE_TO_TOKEN[role];
  expect(token, `no objectOverlay token for ${role} (${cssVar})`).toBeDefined();
  const hex = (surfaceColors.objectOverlay as Record<string, string>)[token!];
  expect(hex, `objectOverlay token ${token} has a value`).toBeDefined();
  return { token: token!, hex };
}

function plaque(container: HTMLElement) {
  return container.querySelector<HTMLElement>('[data-frame="plaque"]');
}

function panel(container: HTMLElement) {
  return container.querySelector<HTMLElement>('[data-frame="panel"]');
}

describe('ObjectOverlay label and action buttons use theme tokens', () => {
  beforeEach(() => {
    useGameStore.getState().hydrate();
    useGameStore.getState().setFocusedObject(null);
    useUiStore.setState({ canvasLayout: START_LAYOUT });
  });

  // Vitest runs without globals, so RTL does not clean up on its own.
  afterEach(() => {
    cleanup();
    useGameStore.getState().setFocusedObject(null);
    useUiStore.setState({ canvasLayout: undefined });
  });

  it('label and buttons use theme tokens', () => {
    // Given the desk object is focused through the game store,
    // when ObjectOverlay renders,
    // then the panel background is var(--theme-object-overlay-surface),
    // the name label's colour is var(--theme-object-overlay-text-accent),
    // and the action button's colour is var(--theme-object-overlay-text) on background var(--theme-object-overlay-surface).
    const { container } = render(<ObjectOverlay />);
    act(() => {
      useGameStore.getState().setFocusedObject(DESK_ID);
    });

    const label = plaque(container);
    expect(label, 'name label is rendered').not.toBeNull();
    expect(label!.textContent).toBe(DESK_NAME.toUpperCase());
    expect(label!.style.color).toBe('var(--theme-object-overlay-text-accent)');

    const overlayPanel = panel(container);
    expect(overlayPanel, 'overlay panel is rendered').not.toBeNull();
    expect(overlayPanel!.style.backgroundColor).toBe('var(--theme-object-overlay-surface)');

    const button = screen.getByRole('button', { name: `${DESK_ACTION_LABEL} ${DESK_NAME}` });
    expect(button.style.color).toBe('var(--theme-object-overlay-text)');
    expect(button.style.backgroundColor).toBe('var(--theme-object-overlay-surface)');
  });

  it('outline: the overlay sets no outlineColor to var(--theme-focus)', () => {
    // REQ-SG15-4: no outline colour in ObjectOverlay refers to the undefined --theme-focus variable.
    // Given the desk object is focused and the overlay is rendered,
    // when every element in the overlay is read for inline outlineColor,
    // then none of them is var(--theme-focus), and no style attribute mentions --theme-focus.
    const { container } = render(<ObjectOverlay />);
    act(() => {
      useGameStore.getState().setFocusedObject(DESK_ID);
    });

    const elements = [container, ...Array.from(container.querySelectorAll<HTMLElement>('*'))];
    for (const el of elements) {
      expect(el.style.outlineColor, `outlineColor on <${el.tagName.toLowerCase()}>`).not.toBe('var(--theme-focus)');
      expect(el.getAttribute('style') ?? '', `theme-focus in <${el.tagName.toLowerCase()}> style`).not.toContain('--theme-focus');
    }
  });

  it('no colour literal and contrast', () => {
    // Given the desk object is focused and the overlay is rendered,
    // when every element in the overlay is read,
    // then no inline colour value contains a hex, rgb or hsl literal,
    // and each rendered text and background pair is listed in themePairs
    // with a WCAG contrast ratio of at least 4.5:1.
    const { container } = render(<ObjectOverlay />);
    act(() => {
      useGameStore.getState().setFocusedObject(DESK_ID);
    });

    const elements = [container, ...Array.from(container.querySelectorAll<HTMLElement>('*'))];
    for (const el of elements) {
      const style = el.getAttribute('style') ?? '';
      expect(style, `colour literal found in <${el.tagName.toLowerCase()} style="${style}">`).not.toMatch(/#|rgb|hsl/i);
    }

    const label = plaque(container);
    const overlayPanel = panel(container);
    const button = screen.getByRole('button', { name: `${DESK_ACTION_LABEL} ${DESK_NAME}` });
    expect(label).not.toBeNull();
    expect(overlayPanel).not.toBeNull();

    // The name label sits on the overlay surface, so its text pairs with the overlay background token.
    const labelText = resolveThemeVar(label!.style.color);
    const labelSurface = resolveThemeVar(overlayPanel!.style.backgroundColor);
    expect(
      themePairs.some((p) => p.surface === 'objectOverlay' && p.text === labelText.token && p.background === labelSurface.token),
      `label pair ${labelText.token} on ${labelSurface.token} is not in themePairs`,
    ).toBe(true);
    expect(contrastRatio(labelText.hex, labelSurface.hex), 'label contrast').toBeGreaterThanOrEqual(4.5);

    // The action button pairs its accentText with its accent background.
    const buttonText = resolveThemeVar(button.style.color);
    const buttonBackground = resolveThemeVar(button.style.backgroundColor);
    expect(
      themePairs.some((p) => p.surface === 'objectOverlay' && p.text === buttonText.token && p.background === buttonBackground.token),
      `button pair ${buttonText.token} on ${buttonBackground.token} is not in themePairs`,
    ).toBe(true);
    expect(contrastRatio(buttonText.hex, buttonBackground.hex), 'button contrast').toBeGreaterThanOrEqual(4.5);
  });
});
