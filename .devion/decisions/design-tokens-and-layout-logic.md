# ADR: Central design tokens and a pure layout function

## Context
The mobile-first UI specification requires one place for breakpoints, spacing, typography and the z-index scale, and a layout decision that adapts to the viewport instead of assuming a fixed aspect ratio. Without a shared module, components would define their own breakpoints and z-index values, which leads to overlap and inconsistent layouts.

## Decision
Add `game/frontend/src/ui/tokens.ts` as the single source of truth for design tokens, mirrored in `tokens.css` as custom properties. Add `game/frontend/src/ui/layout.ts` with a pure function that takes viewport width and height and returns a breakpoint class (compact, medium, expanded, large, xlarge) and a layout mode. The mode is chosen by orientation: stacked for portrait, split for landscape. The function has no DOM dependency and is unit tested.

## Consequences
- Components import tokens instead of hard-coding sizes or z-index values.
- Breakpoint and layout behaviour can be tested without a browser.
- The TypeScript and CSS token values must be kept in sync; a drift test or a single generation step may be needed later.
- Layout mode depends on orientation, not on width alone, so a wide landscape phone (844x390) gets the split layout while a portrait tablet (768x1024) stays stacked.