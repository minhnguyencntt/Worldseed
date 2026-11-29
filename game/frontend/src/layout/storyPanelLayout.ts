import { ROOM_FRAME_BORDER_PX, ROOM_H, ROOM_W } from './roomLayout';

// Width of the story panel when it is docked beside the room (REQ-SG2-3).
export const DOCKED_PANEL_WIDTH_PX = 320;

export type LayoutRect = { x: number; y: number; w: number; h: number };

export type DockedSlots = { room: LayoutRect; panel: LayoutRect };

// Docked placement: the room slot is the integer-zoomed room plus the frame border on each side,
// centred in the free width left of the panel and the full height; the panel sits at the right
// edge with the same height. Pure: numbers in, rectangles out.
export function dockedSlots(width: number, height: number): DockedSlots {
  const panelW = Math.min(DOCKED_PANEL_WIDTH_PX, Math.max(0, width));
  const areaW = Math.max(0, width - panelW);
  const availW = Math.max(0, areaW - 2 * ROOM_FRAME_BORDER_PX);
  const availH = Math.max(0, height - 2 * ROOM_FRAME_BORDER_PX);
  const zoom = Math.max(1, Math.floor(Math.min(availW / ROOM_W, availH / ROOM_H)));
  const roomW = ROOM_W * zoom + 2 * ROOM_FRAME_BORDER_PX;
  const roomH = ROOM_H * zoom + 2 * ROOM_FRAME_BORDER_PX;
  return {
    room: { x: (areaW - roomW) / 2, y: (height - roomH) / 2, w: roomW, h: roomH },
    panel: { x: areaW, y: 0, w: panelW, h: height },
  };
}
