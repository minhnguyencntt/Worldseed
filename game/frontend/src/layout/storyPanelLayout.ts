// Width of the story panel when it is docked beside the room (REQ-SG2-3).
export const DOCKED_PANEL_WIDTH_PX = 320;

export type LayoutRect = { x: number; y: number; w: number; h: number };

export type DockedSlots = { room: LayoutRect; panel: LayoutRect };

// Docked placement: the room fills the free width left of the panel and the full height,
// and the panel sits at the right edge with the same height. Pure: numbers in, rectangles out.
export function dockedSlots(width: number, height: number): DockedSlots {
  const panelW = Math.min(DOCKED_PANEL_WIDTH_PX, Math.max(0, width));
  const roomW = Math.max(0, width - panelW);
  return {
    room: { x: 0, y: 0, w: roomW, h: height },
    panel: { x: roomW, y: 0, w: panelW, h: height },
  };
}
