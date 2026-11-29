// Pure screen-to-game mapping: no Phaser import.
export interface ScreenRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

// Maps a client (DOM) point to logical game coordinates using the canvas's current bounding rect,
// so zoom and offset are covered by the rect itself.
// Returns null for a zero-size rect or any non-finite input, so callers skip the click instead of mapping to 0.
export const screenToGame = (
  clientX: number,
  clientY: number,
  rect: ScreenRect,
  gameWidth: number,
  gameHeight: number,
): { x: number; y: number } | null => {
  const inputs = [clientX, clientY, rect.left, rect.top, rect.width, rect.height];
  if (!inputs.every(Number.isFinite) || rect.width === 0 || rect.height === 0) return null;
  return {
    x: ((clientX - rect.left) / rect.width) * gameWidth,
    y: ((clientY - rect.top) / rect.height) * gameHeight,
  };
};
