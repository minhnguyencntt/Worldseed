export type Rect = { x: number; y: number; width: number; height: number };

export const LABEL_GAP = 8;

export function labelAnchor(object: Rect, canvas: Rect, panel: Rect | null, label: { width: number; height: number }): { x: number; y: number } {
  let x = object.x + object.width / 2 - label.width / 2;
  let y = object.y - LABEL_GAP - label.height;
  x = Math.min(Math.max(x, canvas.x), canvas.x + canvas.width - label.width);
  y = Math.min(Math.max(y, canvas.y), canvas.y + canvas.height - label.height);
  return { x, y };
}
