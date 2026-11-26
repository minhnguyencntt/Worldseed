import { DOCKED_PANEL_WIDTH_PX } from '../layout/storyPanelLayout';

export type StoryPanelPlacement = 'docked' | 'bottom-sheet';
export interface Rect { x: number; y: number; width: number; height: number; }
export interface CanvasRectInput { viewportWidth: number; viewportHeight: number; headerHeight: number; placement: StoryPanelPlacement; sheetHeight: number; }
const DOCKED_PANEL_WIDTH = DOCKED_PANEL_WIDTH_PX;
export const HEADER_HEIGHT = 56;
export const HEADER_TEXT_MIN_PX = 14;

// Canvas rectangle for the room: starts under the header (HEADER_HEIGHT); docked placement gives up the
// panel's width on the right, bottom-sheet placement gives up the sheet's height at the bottom.
export function canvasRect(input: CanvasRectInput): Rect {
  const { viewportWidth, viewportHeight, placement, sheetHeight } = input;
  const availableHeight = Math.max(0, viewportHeight - HEADER_HEIGHT);
  if (placement === 'docked') {
    return { x: 0, y: HEADER_HEIGHT, width: Math.max(0, viewportWidth - DOCKED_PANEL_WIDTH), height: availableHeight };
  }
  return { x: 0, y: HEADER_HEIGHT, width: viewportWidth, height: Math.max(0, availableHeight - sheetHeight) };
}

// Story panel rectangle for the same inputs: docked is the right-hand column under the
// header; bottom-sheet is the bottom sheetHeight rows of the viewport.
export function storyPanelRect(input: CanvasRectInput): Rect {
  const { viewportWidth, viewportHeight, headerHeight, placement, sheetHeight } = input;
  if (placement === 'docked') {
    return {
      x: Math.max(0, viewportWidth - DOCKED_PANEL_WIDTH),
      y: headerHeight,
      width: Math.min(DOCKED_PANEL_WIDTH, viewportWidth),
      height: Math.max(0, viewportHeight - headerHeight),
    };
  }
  return {
    x: 0,
    y: Math.max(0, viewportHeight - sheetHeight),
    width: viewportWidth,
    height: sheetHeight,
  };
}
