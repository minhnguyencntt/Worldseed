export const DOCKED_MIN_WIDTH = 640;
export type StoryPanelPlacement = { kind: 'docked' } | { kind: 'bottom-sheet' };

export function storyPanelPlacement(width: number, height: number): StoryPanelPlacement {
  return width >= DOCKED_MIN_WIDTH ? { kind: 'docked' } : { kind: 'bottom-sheet' };
}
