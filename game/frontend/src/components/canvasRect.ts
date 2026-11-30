import { ROOM_H, ROOM_W } from '../layout/roomLayout';
import { BOTTOM_SHEET_EXPANDED_RATIO, BOTTOM_SHEET_MAX_EXPANDED } from '../layout/storyPanelPlacement';
import { fontSizes } from '../theme/fonts';

export type StoryPanelPlacement = 'docked' | 'bottom-sheet';
export interface Rect { x: number; y: number; width: number; height: number; }
// `placement` is kept for callers; pane geometry is decided by viewportWidth (768 px breakpoint).
export interface CanvasRectInput { viewportWidth: number; viewportHeight: number; headerHeight: number; placement: StoryPanelPlacement; sheetHeight: number; }
export interface StoryAndInventoryRects { story: Rect; inventory: Rect; }
export const HEADER_HEIGHT = 56;
export const HEADER_TEXT_MIN_PX = fontSizes.display.md;
export const HEADER_CONTROL_MIN_PX = 44;
export const HEADER_EDGE_PX = 8;
export const HEADER_SUGGEST_MIN_PX = 96;
// Breakpoint between the side-column layout and the stacked layout (story and inventory/log take turns).
export const PANE_BREAKPOINT_PX = 768;
// Gap between the room pane and the side column, and between the story and inventory/log panes.
export const PANE_GAP = 8;

// Header spans the whole viewport. Below 768 px the title is capped so two edges, Suggest, the menu
// button and two gaps still fit; at 768 px and wider the title is uncapped.
export function headerLayout(viewportWidth: number) {
  return {
    left: 0,
    width: viewportWidth,
    titleMaxWidth:
      viewportWidth >= PANE_BREAKPOINT_PX
        ? null
        : Math.max(0, viewportWidth - 2 * HEADER_EDGE_PX - HEADER_CONTROL_MIN_PX - HEADER_SUGGEST_MIN_PX - 2 * PANE_GAP),
  };
}

// Largest whole-number scale s >= 1 such that ROOM_W*s fits paneW and ROOM_H*s fits paneH.
// Accepts (paneW, paneH) or a { width, height } object.
export function computeZoom(paneW: number | { width: number; height: number }, paneH?: number): number {
  const w = typeof paneW === 'number' ? paneW : paneW.width;
  const h = typeof paneW === 'number' ? (paneH ?? 0) : paneW.height;
  return Math.max(1, Math.floor(Math.min(w / ROOM_W, h / ROOM_H)));
}

// Height of the bottom sheet below 768 px (the story sheet's expanded height); 0 at 768 px and wider.
export function sheetHeightFor(viewportWidth: number, viewportHeight: number): number {
  if (viewportWidth >= PANE_BREAKPOINT_PX) return 0;
  return Math.min(BOTTOM_SHEET_MAX_EXPANDED, Math.floor(viewportHeight * BOTTOM_SHEET_EXPANDED_RATIO));
}

// Side column width: 320 px at 768 to 1023 px, clamp(W*0.25, 320, 400) at 1024 px and above.
export function sideColumnWidth(viewportWidth: number): number {
  if (viewportWidth < 1024) return 320;
  return Math.min(400, Math.max(320, viewportWidth * 0.25));
}

// Room pane: below 768 px it is full width under the header and runs to the viewport bottom (the bottom
// sheet overlays its lower part); at 768 px and wider it is everything left of the side column, under
// the header, also to the viewport bottom.
export function roomPaneRect(input: CanvasRectInput): Rect {
  const { viewportWidth, viewportHeight, headerHeight } = input;
  if (viewportWidth < PANE_BREAKPOINT_PX) {
    return {
      x: 0,
      y: headerHeight,
      width: viewportWidth,
      height: Math.max(0, viewportHeight - headerHeight),
    };
  }
  return {
    x: 0,
    y: headerHeight,
    width: Math.max(0, viewportWidth - sideColumnWidth(viewportWidth) - PANE_GAP),
    height: Math.max(0, viewportHeight - headerHeight),
  };
}

// Canvas rectangle for the room: ROOM_W*s by ROOM_H*s, s = computeZoom(pane), centred horizontally in the room pane.
// Below 768 px the canvas sits directly under the header (top = header bottom) so no empty band remains;
// at 768 px and wider it is centred vertically in the room pane.
export function canvasRect(input: CanvasRectInput): Rect {
  const pane = roomPaneRect(input);
  const s = computeZoom(pane.width, pane.height);
  const width = ROOM_W * s;
  const height = ROOM_H * s;
  const top =
    input.viewportWidth < PANE_BREAKPOINT_PX ? pane.y : pane.y + (pane.height - height) / 2;
  return {
    x: pane.x + (pane.width - width) / 2,
    y: top,
    width,
    height,
  };
}

// Story pane and inventory/log pane. At 768 px and wider they stack in the side column to the right
// of the room pane (story on top, inventory/log below). Below 768 px they share one rectangle under
// the room pane; the tabs choose which one is shown.
export function storyPanelRect(input: CanvasRectInput): StoryAndInventoryRects {
  const { viewportWidth, viewportHeight, headerHeight, sheetHeight } = input;
  if (viewportWidth < PANE_BREAKPOINT_PX) {
    const sheet = Math.min(Math.max(0, sheetHeight), viewportHeight);
    const rect = { x: 0, y: viewportHeight - sheet, width: viewportWidth, height: sheet };
    return { story: rect, inventory: { ...rect } };
  }
  const x = Math.max(0, viewportWidth - sideColumnWidth(viewportWidth));
  const width = Math.min(sideColumnWidth(viewportWidth), viewportWidth);
  const total = Math.max(0, viewportHeight - headerHeight);
  const storyHeight = Math.floor(Math.max(0, total - PANE_GAP) / 2);
  const storyY = headerHeight;
  const inventoryY = headerHeight + storyHeight + PANE_GAP;
  return {
    story: { x, y: storyY, width, height: storyHeight },
    inventory: { x, y: inventoryY, width, height: Math.max(0, viewportHeight - inventoryY) },
  };
}
