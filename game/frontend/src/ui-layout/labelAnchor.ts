export type Rect = { x: number; y: number; width: number; height: number };

export const LABEL_GAP = 8;

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

export function labelAnchor(object: Rect, canvas: Rect, panel: Rect | null, label: { width: number; height: number }): { x: number; y: number } {
  const objectInCanvas = {
    x: object.x - canvas.x,
    y: object.y - canvas.y,
    width: object.width,
    height: object.height,
  };
  const clampX = (x: number) => Math.min(Math.max(x, 0), canvas.width - label.width);
  const clampY = (y: number) => Math.min(Math.max(y, 0), canvas.height - label.height);
  let x = clampX(Math.round(objectInCanvas.x + objectInCanvas.width / 2 - label.width / 2));
  let y = clampY(Math.round(objectInCanvas.y - LABEL_GAP - label.height));
  if (panel && rectsIntersect({ x, y, width: label.width, height: label.height }, panel)) {
    y = clampY(Math.round(objectInCanvas.y + objectInCanvas.height + LABEL_GAP));
  }
  return { x: canvas.x + x, y: canvas.y + y };
}
