import { breakpoints, type BreakpointClass } from './tokens';

export type LayoutMode = 'stacked' | 'split';

export interface Layout {
  breakpoint: BreakpointClass;
  mode: LayoutMode;
}

export function getBreakpoint(width: number): BreakpointClass {
  if (width >= breakpoints.xlarge) return 'xlarge';
  if (width >= breakpoints.large) return 'large';
  if (width >= breakpoints.expanded) return 'expanded';
  if (width >= breakpoints.medium) return 'medium';
  return 'compact';
}

/**
 * Pure function of viewport size (no DOM access).
 * Mode follows orientation: landscape (width > height) is split,
 * portrait is stacked. A square viewport (width === height) is stacked:
 * with no spare horizontal room, the mobile-first stacked layout is safest.
 */
export function getLayout(width: number, height: number): Layout {
  return {
    breakpoint: getBreakpoint(width),
    mode: width > height ? 'split' : 'stacked',
  };
}
