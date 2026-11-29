import { palette } from './tokens';

export const panelFrame = {
  borderWidthPx: 2,
  borderLight: palette.cream,
  borderDark: palette.ink1, // '#241b33'
  innerShadow: 'inset 0 -2px 0 ' + palette.ink2,
} as const;

export const buttonStates = {
  hover: {
    background: palette.ink1,
    color: palette.cream,
    outline: palette.gold,
    transform: 'translateY(-1px)',
  },
  focus: {
    background: palette.ink2,
    color: palette.white,
    outline: palette.lamp,
    transform: 'none',
  },
  pressed: {
    background: palette.ink0,
    color: palette.sand,
    outline: palette.wood2,
    transform: 'translateY(1px)',
  },
} as const;

/** CSS custom properties carrying shared hover/focus/pressed tokens. */
export const buttonStateVars = {
  '--btn-hover-bg': buttonStates.hover.background,
  '--btn-hover-color': buttonStates.hover.color,
  '--btn-hover-outline': buttonStates.hover.outline,
  '--btn-hover-transform': buttonStates.hover.transform,
  '--btn-focus-bg': buttonStates.focus.background,
  '--btn-focus-color': buttonStates.focus.color,
  '--btn-focus-outline': buttonStates.focus.outline,
  '--btn-focus-transform': buttonStates.focus.transform,
  '--btn-pressed-bg': buttonStates.pressed.background,
  '--btn-pressed-color': buttonStates.pressed.color,
  '--btn-pressed-outline': buttonStates.pressed.outline,
  '--btn-pressed-transform': buttonStates.pressed.transform,
} as const;

/** Every frame colour and shared state value as a CSS custom property. App sets them once on its root; components reference them with var(). */
export const frameCssVariables = (): Record<string, string> => ({
  '--frame-border-light': panelFrame.borderLight,
  '--frame-border-dark': panelFrame.borderDark,
  '--frame-inner-shadow': panelFrame.innerShadow,
  ...buttonStateVars,
});
