import { DOCKED_PANEL_WIDTH_PX } from '../layout/storyPanelLayout';

export type StoryPanelPlacement = 'docked' | 'bottom-sheet';
export interface Rect { x: number; y: number; width: number; height: number; }
export interface CanvasRectInput { viewportWidth: number; viewportHeight: number; headerHeight: number; placement: StoryPanelPlacement; sheetHeight: number; }
const DOCKED_PANEL_WIDTH = DOCKED_PANEL_WIDTH_PX;

// Canvas rectangle for the room: starts under the header; docked placement gives up the
// panel's width on the right, bottom-sheet placement gives up the sheet's height at the bottom.
export function canvasRect(input: CanvasRectInput): Rect {
  const { viewportWidth, viewportHeight, headerHeight, placement, sheetHeight } = input;
  const availableHeight = Math.max(0, viewportHeight - headerHeight);
  if (placement === 'docked') {
    return { x: 0, y: headerHeight, width: Math.max(0, viewportWidth - DOCKED_PANEL_WIDTH), height: availableHeight };
  }
  return { x: 0, y: headerHeight, width: viewportWidth, height: Math.max(0, availableHeight - sheetHeight) };
}
