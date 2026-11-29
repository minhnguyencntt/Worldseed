// Pure screen-to-game mapping: no Phaser import.
export interface ScreenRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

// Maps a client (DOM) point to logical game coordinates using the canvas rect.
export const screenToGame = (
  cx: number,
  cy: number,
  r: ScreenRect,
  l: { width: number; height: number },
): { x: number; y: number } => ({
  x: ((cx - r.left) * l.width) / r.width,
  y: ((cy - r.top) * l.height) / r.height,
});
