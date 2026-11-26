export const DOCKED_MIN_WIDTH = 640;
export const BOTTOM_SHEET_COLLAPSED_HEIGHT = 56;
export const BOTTOM_SHEET_MAX_EXPANDED = 365;
export const BOTTOM_SHEET_EXPANDED_RATIO = 0.45;
export type StoryPanelPlacement =
  | { kind: 'docked' }
  | { kind: 'bottom-sheet'; collapsedHeight: number; expandedHeight: number };

export function storyPanelPlacement(width: number, height: number): StoryPanelPlacement {
  if (width >= DOCKED_MIN_WIDTH) {
    return { kind: 'docked' };
  }
  return {
    kind: 'bottom-sheet',
    collapsedHeight: BOTTOM_SHEET_COLLAPSED_HEIGHT,
    expandedHeight: Math.min(BOTTOM_SHEET_MAX_EXPANDED, Math.floor(height * BOTTOM_SHEET_EXPANDED_RATIO)),
  };
}
