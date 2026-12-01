import type { Room } from './types';

/** Mouse and touch pointers alike: only the page coordinates are read. */
export interface TapPointer {
  clientX: number;
  clientY: number;
}

/** The canvas's displayed rectangle (getBoundingClientRect). */
export interface DisplayRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Map a pointer to the room point under it. The room is fitted (contained, centred) inside rect,
 * so letterbox bars give no point. Nothing is cached: pass the current rect on every call.
 */
export function tapToWorld(
  pointer: TapPointer,
  rect: DisplayRect,
  room: Pick<Room, 'width' | 'height'>,
): { x: number; y: number } | null {
  const { clientX, clientY } = pointer;
  if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return null;
  if (!(rect.width > 0) || !(rect.height > 0) || !(room.width > 0) || !(room.height > 0)) return null;
  const scale = Math.min(rect.width / room.width, rect.height / room.height);
  const x = (clientX - (rect.left + (rect.width - room.width * scale) / 2)) / scale;
  const y = (clientY - (rect.top + (rect.height - room.height * scale) / 2)) / scale;
  if (x < 0 || y < 0 || x > room.width || y > room.height) return null;
  return { x, y };
}
