import type { Rect } from '../ui-layout/labelAnchor';

export interface CanvasLayout { left: number; top: number; zoom: number; dpr: number; }

export interface AnchorInput {
  position: { x: number; y: number };
  bounds?: { x: number; y: number; width: number; height: number };
  scale: number;
  zoom: number;
  offset: { left: number; top: number };
  dpr: number;
}

export interface Anchor {
  top: { x: number; y: number };
  bottom: { x: number; y: number };
}

/**
 * Converts an object's world-space bounds into CSS-pixel anchor points
 * (top-centre and bottom-centre) relative to the viewport.
 * Returns null when the object has no bounds.
 */
export function anchorFor(input: AnchorInput): Anchor | null {
  const { position, bounds, scale, zoom, offset, dpr } = input;
  if (!bounds) return null;

  const z = zoom / dpr;
  const x = offset.left + (position.x + (bounds.x + bounds.width / 2) * scale) * z;
  const topY = offset.top + (position.y + bounds.y * scale) * z;
  const bottomY = offset.top + (position.y + (bounds.y + bounds.height) * scale) * z;

  return {
    top: { x, y: topY },
    bottom: { x, y: bottomY },
  };
}

const ACTION_GROUP_GAP = 8;

/**
 * Places the object action group in its own rectangle beside the name label:
 * 8px below the label, or 8px above it when that position would overlap the panel.
 * The result is clamped inside the canvas rectangle.
 */
export function actionGroupRect(
  label: Rect,
  group: { width: number; height: number },
  panel: Rect | null,
  canvas: Rect,
): Rect {
  let top = label.y + label.height + ACTION_GROUP_GAP;
  const below: Rect = { x: label.x, y: top, width: group.width, height: group.height };
  if (panel && rectsOverlap(below, panel)) {
    top = label.y - ACTION_GROUP_GAP - group.height;
  }
  const left = Math.min(Math.max(label.x, canvas.x), canvas.x + canvas.width - group.width);
  top = Math.min(Math.max(top, canvas.y), canvas.y + canvas.height - group.height);
  return { x: left, y: top, width: group.width, height: group.height };
}

function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}
