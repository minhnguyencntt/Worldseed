/**
 * Single source of truth for design tokens.
 * Mirrored as CSS custom properties in tokens.css: keep the two in sync.
 */

export const breakpoints = {
  compact: 0,
  medium: 600,
  expanded: 840,
  large: 1200,
  xlarge: 1600,
} as const;

export type BreakpointClass = keyof typeof breakpoints;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

export const typeSizes = {
  heading: 24,
  headingLarge: 32,
  section: 18,
  sectionLarge: 22,
  body: 16,
  secondary: 14,
} as const;

/** Minimum size of a primary touch control, in CSS pixels. */
export const touchTarget = 44;

export const zIndex = {
  L0: 0,
  L10: 10,
  L20: 20,
  L30: 30,
  L40: 40,
  L50: 50,
  L60: 60,
} as const;

/**
 * Shared rule for the HUD buttons (START OVER and inventory): one size, one inset from the
 * top-right safe-area corner, one gap between them, and the HUD layer. Mirrored in tokens.css.
 */
export const hudButton = {
  size: 48,
  gap: spacing.sm,
  inset: spacing.sm,
  zIndex: zIndex.L20,
} as const;
