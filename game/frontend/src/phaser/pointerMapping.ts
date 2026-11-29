// Pure screen-to-game mapping: no Phaser import.
export interface ScreenRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

// Maps a client (DOM) point to logical game coordinates using the canvas's current bounding rect,
// so zoom and offset are covered by the rect itself.
export const screenToGame = (
  clientX: number,
  clientY: number,
  rect: ScreenRect,
  gameWidth: number,
  gameHeight: number,
): { x: number; y: number } => ({
  x: ((clientX - rect.left) / rect.width) * gameWidth,
  y: ((clientY - rect.top) / rect.height) * gameHeight,
});
