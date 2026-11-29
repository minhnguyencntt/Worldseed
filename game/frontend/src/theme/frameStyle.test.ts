import { createElement } from 'react';
import { render, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { panelFrame, buttonStates, palette } from './index';
import { panelFrame as framePanel, buttonStates as frameButtons, frameCssVariables } from './frameStyle';
import { Button, type ButtonVariant } from '../components/ui/button';
import { Frame, type FrameKind } from '../components/ui/Frame';

afterEach(cleanup);

const paletteValues = (): string[] => {
  const walk = (v: unknown): string[] =>
    typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(walk) : [];
  return walk(palette as unknown);
};

const stateTokenValues = (): string[] => {
  const out: string[] = [];
  for (const k of ['hover', 'focus', 'pressed'] as const) {
    for (const v of Object.values(buttonStates[k])) out.push(String(v));
  }
  return out;
};

const styleText = (el: Element): string => (el.getAttribute('style') ?? '').replace(/\s+/g, ' ').toLowerCase();

describe('frame border and shared states', () => {
  it('panelFrame has a 2 px border with distinct palette colours', () => {
    expect(panelFrame.borderWidthPx).toBe(2);
    const values = paletteValues();
    expect(values).toContain(panelFrame.borderLight);
    expect(values).toContain(panelFrame.borderDark);
    expect(panelFrame.borderLight).not.toBe(panelFrame.borderDark);
    expect(panelFrame.innerShadow).toContain('inset');
  });

  it('buttonStates defines hover, focus and pressed tokens', () => {
    for (const k of ['hover', 'focus', 'pressed'] as const) {
      expect(Object.keys(buttonStates[k]).sort()).toEqual(['background', 'color', 'outline', 'transform']);
    }
  });

  it.each(['default', 'ghost'] as ButtonVariant[])('Button %s variant carries the shared state tokens', (variant) => {
    const { container } = render(createElement(Button, { variant }, 'x'));
    const text = styleText(container.firstElementChild!);
    for (const v of stateTokenValues()) expect(text).toContain(v.toLowerCase());
  });

  it.each(['bar', 'panel', 'plaque', 'parchment', 'slot'] as FrameKind[])(
    'Frame %s applies the panelFrame border and shared state tokens',
    (kind) => {
      const { container } = render(createElement(Frame, { kind }, 'x'));
      const el = container.firstElementChild as HTMLElement;
      expect(el.style.borderTopWidth).toBe(`${panelFrame.borderWidthPx}px`);
      expect(el.style.borderRadius).toMatch(/^0(px)?$/);
      const text = styleText(el);
      for (const v of stateTokenValues()) expect(text).toContain(v.toLowerCase());
    },
  );

  it('panelFrame and buttonStates resolve to palette colours with ink1 border', () => {
    const values = paletteValues();
    expect(framePanel.borderDark).toBe('#241b33');
    expect(palette.ink1).toBe('#241b33');
    const colours = [
      framePanel.borderLight,
      framePanel.borderDark,
      ...(['hover', 'focus', 'pressed'] as const).flatMap((k) => [
        frameButtons[k].background,
        frameButtons[k].color,
        frameButtons[k].outline,
      ]),
    ];
    for (const v of colours) {
      expect(v).not.toBe('');
      expect(values).toContain(v);
    }
    expect(framePanel.innerShadow).not.toBe('');
    for (const v of Object.values(frameCssVariables())) expect(v).not.toBe('');
    expect(frameCssVariables()['--frame-border-dark']).toBe('#241b33');
  });

  it('panel frame and buttons use palette colours', () => {
    const values = paletteValues();
    expect(framePanel.borderDark).toBe('#241b33');
    const all = [
      framePanel.borderLight,
      framePanel.borderDark,
      framePanel.innerShadow,
      ...Object.values(frameButtons.hover),
      ...Object.values(frameButtons.focus),
      ...Object.values(frameButtons.pressed),
      ...Object.values(frameCssVariables()),
    ];
    for (const v of all) {
      expect(v).toBeTruthy();
      expect(v).not.toBe('');
    }
    for (const v of [framePanel.borderLight, framePanel.borderDark]) expect(values).toContain(v);
    for (const k of ['hover', 'focus', 'pressed'] as const) {
      expect(values).toContain(frameButtons[k].background);
      expect(values).toContain(frameButtons[k].color);
      expect(values).toContain(frameButtons[k].outline);
    }
  });
});
