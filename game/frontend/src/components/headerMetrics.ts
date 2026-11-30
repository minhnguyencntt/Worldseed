import { fontSizes } from '../theme/fonts';

// Shared header sizes. Layout itself is CSS; these are the touch-target and text minimums.
export const HEADER_TEXT_MIN_PX = fontSizes.display.md;
export const HEADER_CONTROL_MIN_PX = 44;
export const HEADER_EDGE_PX = 8;
export const HEADER_SUGGEST_MIN_PX = 96;
export const HEADER_MAX_PHONE_PX = 56;
export const HEADER_MAX_DESKTOP_PX = 64;
// Width from which the header shows every control inline and the panes sit in a side column.
export const PANE_BREAKPOINT_PX = 768;
export const PANE_GAP = 8;
// Measured width of 'The Boy's Room' at the 16px display size (224px), rounded up.
export const HEADER_TITLE_MIN_PX = 224;
export const HEADER_ICON_BUTTON_PX = 44;
