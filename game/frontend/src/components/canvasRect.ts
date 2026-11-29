import { DOCKED_PANEL_WIDTH_PX } from '../layout/storyPanelLayout';
import { ROOM_FRAME_BORDER_PX, ROOM_H, ROOM_W } from '../layout/roomLayout';
import { fontSizes } from '../theme/fonts';

export type StoryPanelPlacement = 'docked' | 'bottom-sheet';
export interface Rect { x: number; y: number; width: number; height: number; }
export interface CanvasRectInput { viewportWidth: number; viewportHeight: number; headerHeight: number; placement: StoryPanelPlacement; sheetHeight: number; }
const DOCKED_PANEL_WIDTH = DOCKED_PANEL_WIDTH_PX;
export const HEADER_HEIGHT = 56;
export const HEADER_TEXT_MIN_PX = fontSizes.display.sm;
export const HEADER_CONTROL_MIN_PX = 44;

// Header spans the whole viewport. Below 768 px the title is capped so that four 44 px controls,
// 96 px for round status and six 8 px gaps still fit; at 768 px and wider the title is uncapped.
export function headerLayout(viewportWidth: number) {
  return {
    left: 0,
    width: viewportWidth,
    titleMaxWidth: viewportWidth >= 768 ? null : Math.max(0, viewportWidth - 4 * HEADER_CONTROL_MIN_PX - 96 - 5 * 8),
  };
}

export function computeZoom(rect: { width: number; height: number }): number {
  return Math.max(1, Math.floor(Math.min(rect.width / ROOM_W, rect.height / ROOM_H)));
}

// Canvas rectangle for the room: starts under the header (headerHeight); docked placement gives up the
// panel's width on the right, bottom-sheet placement gives up the sheet's height at the bottom.
// Returns GAME_WIDTH*zoom by GAME_HEIGHT*zoom centred in the slot inside the frame border.
export function canvasRect(input: CanvasRectInput): Rect {
  const { viewportWidth, viewportHeight, headerHeight, placement, sheetHeight } = input;
  const availableHeight = Math.max(0, viewportHeight - headerHeight);
  const slotX = 0;
  const slotY = headerHeight;
  const slotWidth =
    placement === 'docked' ? Math.max(0, viewportWidth - DOCKED_PANEL_WIDTH) : viewportWidth;
  const slotHeight =
    placement === 'docked' ? availableHeight : Math.max(0, availableHeight - sheetHeight);

  const innerWidth = Math.max(0, slotWidth - 2 * ROOM_FRAME_BORDER_PX);
  const innerHeight = Math.max(0, slotHeight - 2 * ROOM_FRAME_BORDER_PX);
  const zoom = computeZoom({ width: innerWidth, height: innerHeight });
  const width = ROOM_W * zoom;
  const height = ROOM_H * zoom;
  return {
    x: slotX + ROOM_FRAME_BORDER_PX + (innerWidth - width) / 2,
    y: slotY + ROOM_FRAME_BORDER_PX + (innerHeight - height) / 2,
    width,
    height,
  };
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
